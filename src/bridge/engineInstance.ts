import { reactive, ref, type Ref } from 'vue'
import {
  QsoEngine,
  type AutoMigratorOptions,
  type ConnectionSnapshot,
  type EngineHostHooks,
  type MigrationState,
  type SourceConfig,
  type SyncProgressEvent
} from '@fmologs/qso-core'
import {
  FmoSourceClient,
  createFmoPlugin,
  createSqlJsLoaderFromHooks,
  type FmoClientOptions
} from '@fmologs/adapter-fmo'
import type { AppDataStore, IKeyValueStorage } from '@fmologs/app-data'
import { createBridgeAppData } from './appDataHost'
import { bindHostLifecycleProbes, createHostHooks } from './hostHooks'
import { createViewScopeController, type ViewScopeController } from './viewScope'
import { setLocalePreference } from '@/i18n'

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
  init(migratorOptions?: Omit<AutoMigratorOptions, 'onProgress'>): Promise<void>
  refreshSources(): Promise<SourceConfig[]>
  dispose(): Promise<void>
}

export interface CreateBridgeOptions {
  dbName?: string
  kvStorage?: IKeyValueStorage
  hooks?: EngineHostHooks
  fmoClientOptions?: FmoClientOptions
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

  const initialized = ref(false)
  const sources = ref<SourceConfig[]>([])
  const dataRevision = ref(0)
  const migrationState = reactive<MigrationState>({
    status: 'idle',
    processed: 0,
    total: 0,
    quarantined: 0
  })
  const connectionStates = reactive<Record<string, ConnectionSnapshot>>({})
  const syncProgressBySource = reactive<Record<string, SyncProgressEvent>>({})

  const clientRealtimeUnsubs = new Map<string, () => void>()

  function wireFmoRealtimeClients() {
    for (const client of engine.connections.listClients()) {
      if (clientRealtimeUnsubs.has(client.sourceId)) continue
      if (client instanceof FmoSourceClient) {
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
          } else if (ev.kind === 'station') {
            engine.events.emit('realtime:station', {
              sourceId: ev.sourceId,
              uid: ev.uid,
              name: ev.name,
              timestamp: ev.timestamp
            })
          } else if (ev.kind === 'messageSummary') {
            engine.events.emit('realtime:messageSummary', {
              sourceId: ev.sourceId,
              unreadCount: ev.unreadCount,
              timestamp: ev.timestamp,
              raw: ev.raw
            })
          }
        })
        clientRealtimeUnsubs.set(client.sourceId, unsub)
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

  const unbindProbes =
    options.bindLifecycleProbes !== false
      ? bindHostLifecycleProbes(() => {
          void engine.connections.probeAllHealth()
        })
      : () => {}

  async function refreshSources(): Promise<SourceConfig[]> {
    const list = await engine.listSources()
    sources.value = list
    await engine.connections.syncSources(list)
    wireFmoRealtimeClients()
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
        const res = await engine.init(migratorOptions)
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
        const savedLocale = await appData.preferences.getLocale()
        setLocalePreference(savedLocale)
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
    for (const unsub of clientRealtimeUnsubs.values()) {
      unsub()
    }
    clientRealtimeUnsubs.clear()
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
    init,
    refreshSources,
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
