import { reactive, ref, type Ref } from 'vue'
import {
  QsoEngine,
  type AutoMigratorOptions,
  type ConnectionSnapshot,
  type EngineHostHooks,
  type ISourceClient,
  type MigrationState,
  type SourceConfig,
  type SyncProgressEvent
} from '@fmologs/qso-core'
import {
  createFmoPlugin,
  createSqlJsLoaderFromHooks,
  type FmoClientOptions
} from '@fmologs/adapter-fmo'
import { createPassportPlugin, type PassportClientOptions } from '@fmologs/adapter-passport'
import type { AppDataStore, IKeyValueStorage } from '@fmologs/app-data'
import { createBridgeAppData } from './appDataHost'
import { disposeAllPooledFmoClients } from './fmoRpcPool'
import { bindHostLifecycleProbes, createHostHooks } from './hostHooks'
import { createViewScopeController, type ViewScopeController } from './viewScope'
import { setLocalePreferenceAsync, type LocalePreference } from '@/i18n'

/**
 * 同步镜像写入 localStorage，保证 Android 原生持久化场景下冷启动首帧也可同步读取偏好。
 */
export function mirrorLocalePreference(pref: LocalePreference): void {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof localStorage !== 'undefined' &&
      typeof localStorage.setItem === 'function'
    ) {
      localStorage.setItem('fmo_locale', pref)
    }
  } catch {
    /* ignore storage errors */
  }
}

export interface BridgeContext {
  readonly engine: QsoEngine
  readonly appData: AppDataStore
  readonly viewScope: ViewScopeController
  readonly initialized: Ref<boolean>
  readonly migrationState: MigrationState
  readonly sources: Ref<SourceConfig[]>
  readonly connectionStates: Record<string, ConnectionSnapshot>
  readonly syncProgressBySource: Record<string, SyncProgressEvent>
  readonly dataRevision: Ref<number>
  readonly speakingVersion: Ref<number>
  init(migratorOptions?: Omit<AutoMigratorOptions, 'onProgress'>): Promise<void>
  refreshSources(): Promise<SourceConfig[]>
  syncRealtimeSources(list: SourceConfig[]): Promise<void>
  dispose(): Promise<void>
}

export interface CreateBridgeOptions {
  dbName?: string
  kvStorage?: IKeyValueStorage
  hooks?: EngineHostHooks
  fmoClientOptions?: FmoClientOptions
  passportClientOptions?: PassportClientOptions
  bindLifecycleProbes?: boolean
}

export function createBridgeContext(options: CreateBridgeOptions = {}): BridgeContext {
  const hooks = options.hooks ?? createHostHooks()
  const appData = createBridgeAppData(options.kvStorage)
  const engine = new QsoEngine({
    dbName: options.dbName,
    hooks
  })

  engine.use(
    createFmoPlugin({
      clientOptions: options.fmoClientOptions,
      loadSqlJs: hooks.loadSqlJs ? createSqlJsLoaderFromHooks(hooks) : undefined
    })
  )
  engine.use(
    createPassportPlugin({
      clientOptions: options.passportClientOptions
    })
  )

  const initialized = ref(false)
  const sources = ref<SourceConfig[]>([])
  const dataRevision = ref(0)
  const speakingVersion = ref(0)
  const migrationState = reactive<MigrationState>({
    status: 'idle',
    processed: 0,
    total: 0,
    quarantined: 0
  })
  const connectionStates = reactive<Record<string, ConnectionSnapshot>>({})
  const syncProgressBySource = reactive<Record<string, SyncProgressEvent>>({})

  const clientRealtimeUnsubs = new Map<string, { client: ISourceClient; unsub: () => void }>()

  function wireFmoRealtimeClients() {
    const activeIds = new Set<string>()
    for (const client of engine.connections.listClients()) {
      if (!client.onRealtimeEvent) continue
      activeIds.add(client.sourceId)

      const existing = clientRealtimeUnsubs.get(client.sourceId)
      if (existing && existing.client === client) continue
      if (existing) {
        existing.unsub()
        clientRealtimeUnsubs.delete(client.sourceId)
      }

      const unsub = client.onRealtimeEvent((ev) => {
        if (ev.kind === 'speaking') {
          engine.events.emit('realtime:speaking', {
            sourceId: ev.sourceId,
            callsign: ev.callsign,
            isSpeaking: ev.isSpeaking,
            grid: ev.grid,
            relayName: ev.relayName,
            timestamp: ev.timestamp,
            raw: ev.raw
          })
        } else if (ev.kind === 'history') {
          const pickPositiveMs = (fallback: number, ...candidates: unknown[]): number => {
            for (const rawTs of candidates) {
              const num = Number(rawTs)
              if (Number.isFinite(num) && num > 0) {
                return num < 1e12 ? num * 1000 : num
              }
            }
            return fallback
          }
          const normalized = ev.items
            .filter(
              (item: any) => item && typeof item.callsign === 'string' && item.callsign.trim()
            )
            .map((item: any) => {
              const startMs = pickPositiveMs(
                ev.timestamp,
                item.startTime,
                item.startedAt,
                item.utcTime
              )
              const endMs = pickPositiveMs(
                startMs,
                item.endTime,
                item.lastSeenAt,
                item.utcTime,
                item.startTime
              )
              return {
                sourceId: ev.sourceId,
                callsign: item.callsign.trim().toUpperCase(),
                grid: typeof item.grid === 'string' ? item.grid : undefined,
                relayName: typeof item.relayName === 'string' ? item.relayName : undefined,
                startedAt: startMs,
                lastSeenAt: endMs
              }
            })
          if (normalized.length > 0) {
            const existingByCallsign = new Map(
              engine.speaking.getHistory(ev.sourceId, ev.timestamp).map((h) => [h.callsign, h])
            )
            const merged = normalized.map((item) => {
              const prev = existingByCallsign.get(item.callsign)
              return prev
                ? {
                    ...item,
                    grid: item.grid || prev.grid,
                    relayName: item.relayName || prev.relayName
                  }
                : item
            })
            engine.speaking.hydrate(ev.sourceId, merged)
            speakingVersion.value++
          }
          if (ev.isSnapshot) {
            const snapshotRecords = ev.items
              .filter(
                (item: any) => item && typeof item.callsign === 'string' && item.callsign.trim()
              )
              .map((item: any) => {
                const startMs = pickPositiveMs(
                  ev.timestamp,
                  item.startTime,
                  item.startedAt,
                  item.utcTime
                )
                const endMs =
                  item.endTime === null || item.endTime === undefined
                    ? null
                    : pickPositiveMs(startMs, item.endTime, item.lastSeenAt)
                return {
                  callsign: item.callsign.trim().toUpperCase(),
                  grid: typeof item.grid === 'string' ? item.grid : '',
                  startTime: startMs,
                  endTime: endMs
                }
              })
            engine.events.emit('realtime:history', {
              sourceId: ev.sourceId,
              items: [],
              timestamp: ev.timestamp,
              isSnapshot: true,
              records: snapshotRecords
            })
          } else {
            const rawHistoryItems = ev.items
              .filter(
                (item: any) => item && typeof item.callsign === 'string' && item.callsign.trim()
              )
              .map((item: any) => {
                const rawTs = Number(item.utcTime ?? item.startTime ?? item.endTime ?? 0)
                const utcSec =
                  Number.isFinite(rawTs) && rawTs > 0
                    ? rawTs >= 1e12
                      ? Math.floor(rawTs / 1000)
                      : Math.floor(rawTs)
                    : Math.floor(ev.timestamp / 1000)
                return {
                  callsign: item.callsign.trim().toUpperCase(),
                  utcTime: utcSec
                }
              })
            engine.events.emit('realtime:history', {
              sourceId: ev.sourceId,
              items: rawHistoryItems,
              timestamp: ev.timestamp
            })
          }
        } else if (ev.kind === 'station') {
          engine.events.emit('realtime:station', {
            sourceId: ev.sourceId,
            uid: ev.uid,
            name: ev.name,
            timestamp: ev.timestamp
          })
        } else if (ev.kind === 'stationImport') {
          engine.events.emit('realtime:stationImport', {
            sourceId: ev.sourceId,
            code: ev.code,
            data: ev.data,
            timestamp: ev.timestamp,
            raw: ev.raw
          })
        } else if (ev.kind === 'messageSummary') {
          engine.events.emit('realtime:messageSummary', {
            sourceId: ev.sourceId,
            messageId: ev.messageId,
            from: ev.from,
            isRead: ev.isRead,
            unreadCount: ev.unreadCount,
            timestamp: ev.timestamp,
            raw: ev.raw
          })
        } else if (ev.kind === 'stamp') {
          engine.events.emit('realtime:stamp', {
            sourceId: ev.sourceId,
            callsign: ev.callsign,
            stampId: ev.stampId,
            blessing: ev.blessing,
            timestamp: ev.timestamp,
            raw: ev.raw
          })
        }
      })
      clientRealtimeUnsubs.set(client.sourceId, { client, unsub })
    }

    // 清理已移除或停用的数据源订阅
    for (const [id, entry] of Array.from(clientRealtimeUnsubs.entries())) {
      if (!activeIds.has(id)) {
        entry.unsub()
        clientRealtimeUnsubs.delete(id)
      }
    }
  }

  const viewScope = createViewScopeController(
    appData,
    () => sources.value,
    (primaryId) => {
      if (primaryId && hooks.nativeEventsBridge?.isNativeManaged) {
        void hooks.nativeEventsBridge.setPrimary(primaryId).catch(() => {})
      }
    }
  )

  engine.events.on('qso:changed', (ev) => {
    dataRevision.value = ev.revision
  })

  engine.events.on('connection:state', (snap) => {
    connectionStates[snap.sourceId] = snap
  })

  engine.events.on('sync:progress', (progress) => {
    syncProgressBySource[progress.sourceId] = progress
  })

  // Web 端将 1h 发言历史同步持久化到 @fmologs/app-data（按 sourceId 隔离）
  // 当 speakingStore 已托管实时连接（activeRealtimeSources !== null）时，由 speakingStore 统一落盘含 serverUid/serverName/endTime 的完整记录，避免双写竞态
  engine.events.on('realtime:speaking', (ev) => {
    speakingVersion.value++
    if (
      activeRealtimeSources === null &&
      !hooks.nativeEventsBridge?.isNativeManaged &&
      ev.isSpeaking &&
      ev.callsign
    ) {
      const items = engine.speaking.getHistory(ev.sourceId, ev.timestamp)
      void appData.speakingHistory.save(ev.sourceId, items, ev.timestamp).catch(() => {})
    }
  })

  const unbindProbes =
    options.bindLifecycleProbes !== false
      ? bindHostLifecycleProbes(() => {
          void engine.connections.probeAllHealth()
        })
      : () => {}

  let activeRealtimeSources: SourceConfig[] | null = null
  let realtimeSyncChain: Promise<void> = Promise.resolve()

  function syncRealtimeSources(list: SourceConfig[]): Promise<void> {
    const snapshot = list.map((src) => ({ ...src, config: { ...src.config } }))
    activeRealtimeSources = snapshot
    const run = realtimeSyncChain
      .catch(() => {})
      .then(async () => {
        await engine.connections.syncSources(snapshot)
        wireFmoRealtimeClients()
        for (const src of snapshot) {
          if (!src.enabled) continue
          const client = engine.connections.getClient(src.id)
          if (!client) continue
          const status = client.getState().status
          if (status === 'idle' || status === 'disconnected' || status === 'error') {
            void client.connect().catch((err) => {
              console.warn(`[Bridge] connect realtime source "${src.id}" failed:`, err)
            })
          }
        }
      })
    realtimeSyncChain = run
    return run
  }

  async function refreshSources(): Promise<SourceConfig[]> {
    const list = await engine.listSources()
    sources.value = list
    if (activeRealtimeSources !== null) {
      // 保留 speakingStore 正在托管的活跃列表，过滤掉已从 Dexie 删除的源，并同步最新 host/protocol 变更
      const byId = new Map(list.map((src) => [src.id, src]))
      const merged = activeRealtimeSources
        .filter((active) => byId.has(active.id))
        .map((active) => {
          const latest = byId.get(active.id)!
          return { ...latest, enabled: active.enabled }
        })
      await syncRealtimeSources(merged)
    } else {
      const next = realtimeSyncChain
        .catch(() => {})
        .then(async () => {
          await engine.connections.syncSources(list)
          wireFmoRealtimeClients()
        })
      realtimeSyncChain = next.catch(() => {})
      await next
    }
    await viewScope.reconcileWithSources(list)
    return list
  }

  let initPromise: Promise<void> | null = null

  async function init(migratorOptions?: Omit<AutoMigratorOptions, 'onProgress'>): Promise<void> {
    if (initialized.value) return
    if (initPromise) return initPromise

    initPromise = (async () => {
      migrationState.status = 'running'
      try {
        const res = await engine.init({
          ...migratorOptions,
          onProgress: (state) => {
            Object.assign(migrationState, state)
          }
        })
        Object.assign(migrationState, engine.getMigrationState())

        // 如果存量迁移恢复了旧的 ViewScope，且新 app-data 尚未保存过，则写入
        if (res.legacyViewScope) {
          const existingScope = await appData.preferences.getViewScope()
          if (!existingScope.primarySourceId && existingScope.selectedSourceIds.length === 0) {
            await appData.preferences.setViewScope(res.legacyViewScope)
          }
        }

        const list = await engine.listSources()
        sources.value = list
        wireFmoRealtimeClients()
        await viewScope.hydrate(list)
        await appData.speakingHistory.cleanupLegacySingleKeys()
        if (!hooks.nativeEventsBridge?.isNativeManaged) {
          for (const src of list) {
            const persisted = await appData.speakingHistory.load(src.id)
            if (persisted.length > 0) {
              engine.speaking.hydrate(
                src.id,
                persisted.map((item) => ({
                  sourceId: item.sourceId || src.id,
                  callsign: item.callsign || '',
                  grid: item.grid,
                  relayName: item.relayName,
                  startedAt: item.startedAt ?? 0,
                  lastSeenAt: item.lastSeenAt ?? 0
                }))
              )
              speakingVersion.value++
            }
          }
        }
        const savedLocale = await appData.preferences.getLocale()
        await setLocalePreferenceAsync(savedLocale)
        mirrorLocalePreference(savedLocale)
        initialized.value = true
      } catch (err) {
        migrationState.status = 'error'
        migrationState.error = err instanceof Error ? err.message : String(err)
        throw err
      } finally {
        initPromise = null
      }
    })()

    return initPromise
  }

  async function dispose(): Promise<void> {
    unbindProbes()
    for (const entry of clientRealtimeUnsubs.values()) {
      entry.unsub()
    }
    clientRealtimeUnsubs.clear()
    if (activeRealtimeSources) {
      activeRealtimeSources.length = 0
    }
    initialized.value = false
    await disposeAllPooledFmoClients()
    await engine.dispose()
  }

  return {
    engine,
    appData,
    viewScope,
    initialized,
    migrationState,
    sources,
    connectionStates,
    syncProgressBySource,
    dataRevision,
    speakingVersion,
    init,
    refreshSources,
    syncRealtimeSources,
    dispose
  }
}

let defaultBridge: BridgeContext | null = null

export function getBridge(): BridgeContext {
  if (!defaultBridge) {
    defaultBridge = createBridgeContext()
  }
  return defaultBridge
}

export function __resetDefaultBridge(): void {
  defaultBridge = null
}
