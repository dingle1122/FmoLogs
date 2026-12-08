<template>
  <div class="passport-view">
    <!-- 未配置 Passport 设备 -->
    <div v-if="passportDevices.length === 0" class="empty-device-state">
      <svg
        viewBox="0 0 24 24"
        width="48"
        height="48"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <circle cx="12" cy="10" r="3.5" />
        <line x1="8.5" y1="10" x2="15.5" y2="10" />
        <line x1="8" y1="17" x2="16" y2="17" />
      </svg>
      <h3>{{ t('passport.noDeviceTitle') }}</h3>
      <p>{{ t('passport.noDeviceHint') }}</p>
      <button class="btn-primary" @click="goSettings">{{ t('passport.goSettings') }}</button>
    </div>

    <div v-else class="passport-content">
      <!-- 顶部设备信息卡（不显示地址/IP，网格以纯文本展示） -->
      <section class="passport-card hero-card">
        <div class="hero-main">
          <div class="hero-station">
            <select
              v-if="passportDevices.length > 1"
              v-model="selectedDeviceId"
              class="device-select"
              :aria-label="t('passport.deviceSelect')"
            >
              <option v-for="dev in passportDevices" :key="dev.id" :value="dev.id">
                {{ dev.name }}
              </option>
            </select>
            <span class="hero-callsign mono">{{ deviceInfo?.call || '--' }}</span>
            <span class="hero-grid-text">
              {{ deviceInfo?.grid || '--'
              }}<template v-if="resolvedGridAddress"> · {{ resolvedGridAddress }}</template>
            </span>
          </div>

          <div class="hero-right">
            <div class="relay-row">
              <span class="relay-label">{{ t('passport.info.relay') }}</span>
              <button
                type="button"
                class="relay-switch-btn"
                :disabled="!deviceInfo || relaySwitching"
                @click="openRelayModal"
              >
                <span class="relay-name">{{ deviceInfo?.relay || '--' }}</span>
                <span class="relay-arrow">▼</span>
              </button>
            </div>
            <div class="relay-row">
              <span class="relay-label">{{ t('passport.info.online') }}</span>
              <span class="relay-online mono">
                {{ deviceInfo ? `${deviceInfo.online} / ${deviceInfo.peak}` : '--' }}
              </span>
            </div>
            <button
              class="btn-secondary btn-sm"
              :disabled="infoLoading"
              @click="refreshDeviceInfo(true)"
            >
              {{ infoLoading ? t('common.status.refreshing') : t('passport.refreshInfo') }}
            </button>
          </div>
        </div>
      </section>

      <!-- Tab 切换（恢复原有独立按钮样式） -->
      <div class="tab-bar">
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'stamps' }"
          @click="activeTab = 'stamps'"
        >
          {{ t('passport.tabs.stamps') }}
          <span v-if="stamps.length > 0" class="tab-count">{{ stamps.length }}</span>
        </button>
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'roll' }"
          @click="activeTab = 'roll'"
        >
          {{ t('passport.tabs.roll') }}
          <span v-if="rollRows.length > 0" class="tab-count">{{ rollRows.length }}</span>
        </button>
      </div>

      <!-- ===== Tab 1: 章册记录（卡片网格展示） ===== -->
      <section v-if="activeTab === 'stamps'" class="passport-card panel-card">
        <div class="panel-toolbar">
          <div class="toolbar-left">
            <input
              v-model="stampSearch"
              type="text"
              class="search-input"
              :placeholder="t('passport.stamps.searchPlaceholder')"
            />
            <select v-model="stampSort" class="sort-select">
              <option value="last">{{ t('passport.stamps.sortLast') }}</option>
              <option value="count">{{ t('passport.stamps.sortCount') }}</option>
              <option value="first">{{ t('passport.stamps.sortFirst') }}</option>
            </select>
          </div>
          <div class="toolbar-right">
            <button
              class="btn-secondary btn-sm"
              :disabled="stampsLoading"
              @click="loadStamps(true)"
            >
              {{
                stampsLoading
                  ? stampsProgress.total > 0
                    ? t('passport.stamps.loading', {
                        current: stampsProgress.current,
                        total: stampsProgress.total
                      })
                    : t('common.status.loading')
                  : t('passport.stamps.refresh')
              }}
            </button>
            <button
              class="btn-secondary btn-sm"
              :disabled="filteredStamps.length === 0"
              @click="exportStampsCsv"
            >
              {{ t('passport.stamps.exportCsv') }}
            </button>
          </div>
        </div>

        <div class="summary-strip">
          <span>
            {{ t('passport.stamps.summaryUnique') }}:
            <strong>{{ filteredStamps.length }}</strong>
          </span>
          <span>
            {{ t('passport.stamps.summaryTotal') }}:
            <strong>{{ totalStampHits }}</strong>
          </span>
        </div>

        <div v-if="filteredStamps.length > 0" class="old-friends-grid">
          <div
            v-for="item in filteredStamps"
            :key="item.c"
            class="friend-card"
            :class="{ 'today-contact': isTodayContact(item.l) }"
          >
            <div class="friend-header">
              <div class="friend-callsign">
                {{ item.c || '-' }}
                <span class="contact-count">&nbsp;x{{ item.t }}</span>
              </div>
            </div>
            <div class="friend-time">
              <div class="time-label">
                {{ t('logs.oldFriends.firstContact') }}{{ formatTimestampMinute(item.f) }}
              </div>
              <div class="time-label">
                {{ t('logs.oldFriends.latestContact') }}{{ formatTimestampMinute(item.l) }}
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="stampsLoading" class="empty-table">{{ t('common.status.loading') }}</div>
        <div v-else class="empty-table">{{ t('passport.stamps.empty') }}</div>
      </section>

      <!-- ===== Tab 2: 点名台（按需独立轮询） ===== -->
      <section v-else class="passport-card panel-card">
        <div class="roll-header">
          <div class="roll-stats">
            <span
              class="roll-status-pill"
              :class="{ running: rollStarted, stopped: !rollStarted && rollZero !== null }"
            >
              {{
                rollStarted
                  ? t('passport.roll.statusRunning')
                  : rollZero !== null
                    ? t('passport.roll.statusStopped')
                    : t('passport.roll.statusIdle')
              }}
            </span>
            <div class="roll-stat">
              <span class="roll-stat-label">{{ t('passport.roll.arrivedCount') }}</span>
              <span class="roll-stat-val accent">{{ rollRows.length }}</span>
              <span v-if="t('passport.roll.unitPerson')" class="roll-stat-unit">{{
                t('passport.roll.unitPerson')
              }}</span>
            </div>
            <div class="roll-stat">
              <span class="roll-stat-label">{{ t('passport.roll.elapsed') }}</span>
              <span class="roll-stat-val mono">{{ formattedElapsed }}</span>
            </div>
          </div>

          <div class="roll-actions">
            <button
              :class="rollStarted ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'"
              @click="toggleRoll"
            >
              {{ rollStarted ? t('passport.roll.stop') : t('passport.roll.start') }}
            </button>
            <button
              class="btn-secondary btn-sm"
              :disabled="rollRows.length === 0"
              @click="exportRollCsv"
            >
              {{ t('passport.roll.exportCsv') }}
            </button>
            <button
              v-if="rollRows.length > 0 && !rollStarted"
              class="btn-text-danger btn-sm"
              @click="clearRollRows"
            >
              {{ t('passport.roll.clear') }}
            </button>
          </div>
        </div>

        <div class="inline-tip">{{ t('passport.roll.inlineEditTip') }}</div>

        <div v-if="rollRows.length > 0">
          <!-- 桌面端表格 -->
          <div class="table-wrap desktop-only">
            <table class="data-table roll-table">
              <colgroup>
                <col class="col-w-idx" />
                <col class="col-w-call" />
                <col class="col-w-first" />
                <col class="col-w-freq" />
                <col class="col-w-device" />
                <col class="col-w-qth" />
                <col class="col-w-ant" />
                <col class="col-w-cnt" />
                <col class="col-w-act" />
              </colgroup>
              <thead>
                <tr>
                  <th class="col-num">{{ t('passport.roll.colIndex') }}</th>
                  <th>{{ t('passport.roll.colCallsign') }}</th>
                  <th>{{ t('passport.roll.colFirst') }}</th>
                  <th>{{ t('passport.roll.colFreq') }}</th>
                  <th>{{ t('passport.roll.colDevice') }}</th>
                  <th>{{ t('passport.roll.colQth') }}</th>
                  <th>{{ t('passport.roll.colAntenna') }}</th>
                  <th class="col-num">{{ t('passport.roll.colCount') }}</th>
                  <th class="col-num"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in rollRows" :key="row.call" :class="{ hot: row.hot }">
                  <td class="col-num dim">{{ idx + 1 }}</td>
                  <td class="callsign-cell">{{ row.call }}</td>
                  <td class="mono dim">{{ formatWallTime(row.first) }}</td>
                  <td
                    v-for="field in editableFields"
                    :key="field"
                    class="editable-cell"
                    :class="{
                      mono: field === 'f',
                      'is-editing':
                        editingCell && editingCell.idx === idx && editingCell.field === field
                    }"
                    :title="row[field] || t('passport.roll.editHint')"
                    @click="startCellEdit(idx, field)"
                  >
                    <span
                      class="cell-text"
                      :class="{
                        'cell-ph': !row[field],
                        'is-hidden':
                          editingCell && editingCell.idx === idx && editingCell.field === field
                      }"
                      >{{ row[field] || '--' }}</span
                    >
                    <input
                      v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                      ref="cellInputRef"
                      v-model="editingValue"
                      type="text"
                      class="cell-input cell-input-overlay"
                      :placeholder="fieldPlaceholder(field)"
                      @keydown="handleCellKeydown"
                      @blur="commitCellEdit(true)"
                      @click.stop
                    />
                  </td>
                  <td class="col-num mono">{{ row.n }}</td>
                  <td class="col-num">
                    <button
                      type="button"
                      class="row-del-btn"
                      :title="t('settings.fmo.delete')"
                      @click="removeRollRow(idx)"
                    >
                      &times;
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 移动端卡片列表 -->
          <div class="mobile-cards">
            <div
              v-for="(row, idx) in rollRows"
              :key="row.call"
              class="m-card"
              :class="{ hot: row.hot }"
            >
              <div class="m-card-head">
                <div class="m-card-title">
                  <span class="dim mono">#{{ idx + 1 }}</span>
                  <span class="callsign-cell">{{ row.call }}</span>
                  <span class="dim mono m-time">{{ formatWallTime(row.first) }}</span>
                </div>
                <div class="m-card-right">
                  <span class="dim mono">x{{ row.n }}</span>
                  <button
                    type="button"
                    class="row-del-btn"
                    :title="t('settings.fmo.delete')"
                    @click="removeRollRow(idx)"
                  >
                    &times;
                  </button>
                </div>
              </div>
              <div class="m-roll-grid">
                <div
                  v-for="field in editableFields"
                  :key="field"
                  class="m-roll-field"
                  @click="startCellEdit(idx, field)"
                >
                  <span class="m-lbl">{{ fieldLabel(field) }}</span>
                  <div class="m-roll-val">
                    <input
                      v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                      ref="cellInputRef"
                      v-model="editingValue"
                      type="text"
                      class="cell-input m-cell-input"
                      :placeholder="fieldPlaceholder(field)"
                      @keydown="handleCellKeydown"
                      @blur="commitCellEdit(true)"
                      @click.stop
                    />
                    <span v-else-if="row[field]" :class="{ mono: field === 'f' }">{{
                      row[field]
                    }}</span>
                    <span v-else class="cell-ph">--</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="empty-table">
          {{
            rollStarted
              ? t('passport.roll.emptyRunning')
              : rollZero !== null
                ? t('passport.roll.emptyStopped')
                : t('passport.roll.emptyIdle')
          }}
        </div>
      </section>
    </div>

    <!-- Passport 信道切换弹框（复用 StationListModal） -->
    <StationListModal
      :visible="showRelayModal"
      :station-list="passportStations"
      :current-station="currentPassportStation"
      :loading="relayListLoading"
      :importing="relaySwitching"
      @close="showRelayModal = false"
      @refresh="loadPassportStations"
      @select="handleSelectRelay"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type {
  PassportInfoResponse,
  PassportRollEvent,
  PassportSourceClient,
  PassportStampItem,
  PassportStationItem
} from '@fmologs/adapter-passport'
import { getBridge, getPooledFmoClient } from '@/bridge'
import { t } from '@/i18n'
import { gridToAddress } from '@/platform/gridService'
import { useSettingsStore } from '@/stores/settingsStore'
import { formatDateTime, unixSecondsToDate } from '@/utils/dateTime'
import { formatTimestampMinute, isTodayContact } from '@/components/home/constants'
import StationListModal from '@/components/home/modals/StationListModal.vue'
import toast from '@/composables/useToast'
import confirmDialog from '@/composables/useConfirm'

type EditableField = 'f' | 'r' | 'q' | 'a'
type StampSortKey = 'last' | 'count' | 'first'

interface RollRow {
  call: string
  first: number
  last: number
  n: number
  f: string
  r: string
  q: string
  a: string
  hot?: boolean
}

const editableFields: EditableField[] = ['f', 'r', 'q', 'a']

const router = useRouter()
const settingsStore = useSettingsStore()

const passportDevices = computed(() =>
  settingsStore.addressList.filter((a) => a.sourceType === 'passport')
)

const selectedDeviceId = ref<string>('')
const selectedDevice = computed(
  () => passportDevices.value.find((d) => d.id === selectedDeviceId.value) || null
)

const activeTab = ref<'stamps' | 'roll'>('stamps')

// ===== 设备信息与网格地址 =====
const deviceInfo = ref<PassportInfoResponse | null>(null)
const infoLoading = ref(false)
const resolvedGridAddress = ref('')
let gridResolveSeq = 0

// ===== Passport 信道列表弹框 =====
const showRelayModal = ref(false)
const passportStations = ref<Array<PassportStationItem & { isPinned: boolean }>>([])
const relayListLoading = ref(false)
const relaySwitching = ref(false)

const currentPassportStation = computed(() => {
  const relayName = deviceInfo.value?.relay?.trim()
  if (!relayName) return null
  const matched = passportStations.value.find((s) => s.name === relayName)
  return matched || { uid: -1, name: relayName }
})

async function loadPassportStations(): Promise<void> {
  const client = getSelectedClient()
  if (!client || relayListLoading.value) return
  relayListLoading.value = true
  try {
    const list = await client.stationControl.getAllStations()
    passportStations.value = list.map((s) => ({ ...s, isPinned: false }))
    const latest = client.getLatestInfo()
    if (latest) {
      deviceInfo.value = latest
      void resolveCurrentGrid(latest.grid)
    }
  } catch (err: any) {
    toast.error(
      err?.message
        ? `${t('realtime.station.refreshListFailed')}: ${err.message}`
        : t('realtime.station.refreshListFailed')
    )
  } finally {
    relayListLoading.value = false
  }
}

function openRelayModal(): void {
  showRelayModal.value = true
  if (passportStations.value.length === 0) {
    void loadPassportStations()
  }
}

async function handleSelectRelay(uid: number | string): Promise<void> {
  const client = getSelectedClient()
  if (!client || relaySwitching.value) return
  relaySwitching.value = true
  try {
    const res = await client.stationControl.setCurrentStation(uid)
    if (res?.ok) {
      showRelayModal.value = false
      await refreshDeviceInfo(false)
      if (res.async) {
        setTimeout(() => {
          void refreshDeviceInfo(false)
        }, 1800)
      }
    }
  } catch (err: any) {
    toast.error(err?.message || t('realtime.station.switchFailed'))
  } finally {
    relaySwitching.value = false
  }
}

function formatGridAddress(
  addr: {
    country?: string
    province?: string
    city?: string
    district?: string
  } | null
): string {
  if (!addr) return ''
  const parts: string[] = []
  for (const seg of [addr.province, addr.city, addr.district]) {
    const clean = (seg || '').trim()
    if (clean && !parts.includes(clean)) parts.push(clean)
  }
  if (parts.length > 0) return parts.join(' ')
  return (addr.country || '').trim()
}

async function resolveCurrentGrid(grid?: string): Promise<void> {
  const seq = ++gridResolveSeq
  const cleanGrid = (grid || '').trim()
  if (!cleanGrid) {
    resolvedGridAddress.value = ''
    return
  }
  const addr = await gridToAddress(cleanGrid)
  if (seq !== gridResolveSeq) return
  resolvedGridAddress.value = formatGridAddress(addr)
}

// ===== 章册状态 =====
const stampsCache = new Map<string, PassportStampItem[]>()
const stamps = ref<PassportStampItem[]>([])
const stampsLoading = ref(false)
const stampsProgress = ref({ current: 0, total: 0 })
const stampSearch = ref('')
const stampSort = ref<StampSortKey>('last')

const filteredStamps = computed(() => {
  const kw = stampSearch.value.trim().toUpperCase()
  const list = kw
    ? stamps.value.filter((item) => item.c.toUpperCase().includes(kw))
    : [...stamps.value]

  return list.sort((a, b) => {
    if (stampSort.value === 'count') return b.t - a.t || b.l - a.l
    if (stampSort.value === 'first') return b.f - a.f
    return b.l - a.l
  })
})

const totalStampHits = computed(() => filteredStamps.value.reduce((sum, item) => sum + item.t, 0))

// ===== 点名台状态（仅在开启点名且处于点名台 Tab 时独立轮询） =====
const rollStarted = ref(false)
const rollZero = ref<number | null>(null)
const rollEndAt = ref<number | null>(null)
const rollRows = ref<RollRow[]>([])
const nowTick = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | null = null
let rollPollTimer: ReturnType<typeof setTimeout> | null = null
let rollSince: number | null = null
let rollLastNow: number | null = null
let rollOffsets: number[] = []
let rollOffsetMs: number | null = null
let rollEmptyPolls = 0

const editingCell = ref<{ idx: number; field: EditableField } | null>(null)
const editingValue = ref('')
const cellInputRef = ref<HTMLInputElement[] | HTMLInputElement | null>(null)

const formattedElapsed = computed(() => {
  if (!rollZero.value) return '--:--'
  const end = rollEndAt.value ?? nowTick.value
  const sec = Math.max(0, Math.floor((end - rollZero.value) / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  return h > 0 ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`
})

function rollStorageKey(deviceId: string): string {
  return `fmologs_passport_roll_v1:${deviceId}`
}

function saveRollState(): void {
  if (!selectedDeviceId.value) return
  try {
    localStorage.setItem(
      rollStorageKey(selectedDeviceId.value),
      JSON.stringify({
        started: rollStarted.value,
        zero: rollZero.value,
        endAt: rollEndAt.value,
        rows: rollRows.value.map(({ hot: _hot, ...rest }) => rest)
      })
    )
  } catch {
    /* ignore storage quota */
  }
}

function loadRollState(deviceId: string): void {
  stopRollPolling()
  editingCell.value = null
  try {
    const raw = localStorage.getItem(rollStorageKey(deviceId))
    if (!raw) {
      rollStarted.value = false
      rollZero.value = null
      rollEndAt.value = null
      rollRows.value = []
      return
    }
    const parsed = JSON.parse(raw)
    rollStarted.value = Boolean(parsed?.started)
    rollZero.value = typeof parsed?.zero === 'number' ? parsed.zero : null
    rollEndAt.value = typeof parsed?.endAt === 'number' ? parsed.endAt : null
    rollRows.value = Array.isArray(parsed?.rows) ? parsed.rows : []
  } catch {
    rollStarted.value = false
    rollZero.value = null
    rollEndAt.value = null
    rollRows.value = []
  }
}

function getSelectedClient(): PassportSourceClient | null {
  const dev = selectedDevice.value
  if (!dev) return null
  return getPooledFmoClient(dev.host, dev.protocol || 'http', 'passport') as PassportSourceClient
}

async function refreshDeviceInfo(showErrorToast = false): Promise<void> {
  const client = getSelectedClient()
  if (!client) {
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    return
  }
  infoLoading.value = true
  try {
    const info = await client.http.getInfo()
    deviceInfo.value = info
    void resolveCurrentGrid(info.grid)
  } catch (err: any) {
    if (showErrorToast) {
      toast.error(err?.message || t('passport.info.disconnected'))
    }
  } finally {
    infoLoading.value = false
  }
}

async function loadStamps(force = false): Promise<void> {
  const dev = selectedDevice.value
  const client = getSelectedClient()
  if (!dev || !client) {
    stamps.value = []
    return
  }
  if (!force && stampsCache.has(dev.id)) {
    stamps.value = stampsCache.get(dev.id) || []
    return
  }
  stampsLoading.value = true
  stampsProgress.value = { current: 0, total: 0 }
  try {
    const res = await client.getAllStamps({
      onProgress: (current, total) => {
        stampsProgress.value = { current, total }
      }
    })
    stampsCache.set(dev.id, res.items)
    stamps.value = res.items
  } catch (err: any) {
    toast.error(t('passport.stamps.loadFailed', { reason: err?.message || String(err) }))
  } finally {
    stampsLoading.value = false
  }
}

function stopRollPolling(): void {
  if (rollPollTimer) {
    clearTimeout(rollPollTimer)
    rollPollTimer = null
  }
}

function noteRollOffset(devNow: number, t0: number, t1: number): void {
  const off = Date.now() - (t1 - t0) / 2 - devNow
  rollOffsets.push(off)
  if (rollOffsets.length > 8) rollOffsets.shift()
  const sorted = [...rollOffsets].sort((a, b) => a - b)
  rollOffsetMs = sorted[Math.floor(sorted.length / 2)] ?? off
}

function applyRollEvent(evt: PassportRollEvent, wallMs: number): void {
  const call = String(evt.c || '')
    .trim()
    .toUpperCase()
  if (!call) return
  const f = typeof evt.f === 'string' ? evt.f.trim() : ''
  const r = typeof evt.r === 'string' ? evt.r.trim() : ''
  const q = typeof evt.a === 'string' ? evt.a.trim() : ''

  const existing = rollRows.value.find((item) => item.call === call)
  if (!existing) {
    const row: RollRow = {
      call,
      first: Math.round(wallMs),
      last: Math.round(wallMs),
      n: 1,
      f,
      r,
      q,
      a: '',
      hot: true
    }
    rollRows.value.push(row)
    setTimeout(() => {
      row.hot = false
    }, 2000)
  } else {
    existing.last = Math.round(wallMs)
    existing.n += 1
    if (f) existing.f = f
    if (r) existing.r = r
    if (q) existing.q = q
  }
  saveRollState()
}

function scheduleNextRollPoll(delayMs?: number): void {
  stopRollPolling()
  if (!rollStarted.value || activeTab.value !== 'roll') return
  const nextMs =
    delayMs ?? (rollEmptyPolls <= 5 ? 1000 : Math.min(5000, 1000 * (rollEmptyPolls - 4)))
  rollPollTimer = setTimeout(() => {
    rollPollTimer = null
    void pollRollStep()
  }, nextMs)
}

async function pollRollStep(): Promise<void> {
  if (!rollStarted.value || activeTab.value !== 'roll') return
  const client = getSelectedClient()
  if (!client) return
  try {
    if (rollSince === null) {
      const t0 = Date.now()
      const base = await client.http.baselineRoll()
      const t1 = Date.now()
      rollSince = base.seq
      rollLastNow = base.now
      noteRollOffset(base.now, t0, t1)
      scheduleNextRollPoll(1000)
      return
    }
    const t0 = Date.now()
    const res = await client.http.getRoll(rollSince)
    const t1 = Date.now()

    if (Number.isFinite(res.now)) {
      if (res.seq < rollSince || (rollLastNow !== null && res.now < rollLastNow - 500)) {
        rollOffsets = []
        rollLastNow = res.now
        rollSince = res.seq
      } else {
        rollLastNow = res.now
      }
      noteRollOffset(res.now, t0, t1)
    }

    let gotNew = false
    for (const evt of res.evt) {
      if (evt.s <= rollSince) continue
      const wallMs = (rollOffsetMs ?? Date.now()) + evt.t
      applyRollEvent(evt, wallMs)
      gotNew = true
      if (evt.s > rollSince) rollSince = evt.s
    }
    if (res.seq > rollSince) rollSince = res.seq
    rollEmptyPolls = gotNew ? 0 : rollEmptyPolls + 1
    scheduleNextRollPoll()
  } catch {
    rollEmptyPolls = Math.min(rollEmptyPolls + 1, 10)
    scheduleNextRollPoll(5000)
  }
}

function formatUnixTime(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '--'
  return formatDateTime(unixSecondsToDate(unixSec))
}

function formatWallTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '--'
  const d = new Date(ms)
  const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

async function saveCsvFile(filename: string, content: string): Promise<void> {
  await getBridge().engine.hooks.saveFile(filename, `\ufeff${content}`, 'text/csv;charset=utf-8')
}

async function exportStampsCsv(): Promise<void> {
  if (filteredStamps.value.length === 0) {
    toast.warning(t('passport.stamps.exportEmpty'))
    return
  }
  const header = '序号,呼号,次数,首次时间,最近时间\n'
  const body = filteredStamps.value
    .map((item, idx) =>
      [
        idx + 1,
        escapeCsvCell(item.c),
        item.t,
        escapeCsvCell(formatUnixTime(item.f)),
        escapeCsvCell(formatUnixTime(item.l))
      ].join(',')
    )
    .join('\n')
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`Passport章册_${stamp}.csv`, header + body)
}

async function exportRollCsv(): Promise<void> {
  if (rollRows.value.length === 0) {
    toast.warning(t('passport.roll.exportEmpty'))
    return
  }
  const header = '序号,呼号,首次到达,语音到达次数,频率MHz,设备,QTH,天线\n'
  const body = rollRows.value
    .map((r, idx) =>
      [
        idx + 1,
        escapeCsvCell(r.call),
        escapeCsvCell(formatDateTime(new Date(r.first))),
        r.n,
        escapeCsvCell(r.f),
        escapeCsvCell(r.r),
        escapeCsvCell(r.q),
        escapeCsvCell(r.a)
      ].join(',')
    )
    .join('\n')
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`Passport点名_${stamp}.csv`, header + body)
}

async function toggleRoll(): Promise<void> {
  if (rollStarted.value) {
    rollStarted.value = false
    rollEndAt.value = Date.now()
    stopRollPolling()
    saveRollState()
    toast.success(t('passport.roll.stoppedToast'))
    return
  }

  if (rollRows.value.length > 0) {
    const confirmed = await confirmDialog.show(
      t('passport.roll.confirmNewRound', { count: rollRows.value.length })
    )
    if (!confirmed) return
  }

  rollRows.value = []
  rollZero.value = Date.now()
  rollEndAt.value = null
  rollSince = null
  rollLastNow = null
  rollOffsets = []
  rollEmptyPolls = 0
  rollStarted.value = true
  saveRollState()
  toast.success(t('passport.roll.startedToast'))
  void pollRollStep()
}

async function clearRollRows(): Promise<void> {
  const confirmed = await confirmDialog.show(t('passport.roll.confirmClear'))
  if (!confirmed) return
  rollRows.value = []
  rollZero.value = null
  rollEndAt.value = null
  saveRollState()
}

function removeRollRow(idx: number): void {
  if (editingCell.value?.idx === idx) {
    editingCell.value = null
  }
  rollRows.value.splice(idx, 1)
  saveRollState()
}

function fieldLabel(field: EditableField): string {
  if (field === 'f') return t('passport.roll.colFreq')
  if (field === 'r') return t('passport.roll.colDevice')
  if (field === 'q') return t('passport.roll.colQth')
  return t('passport.roll.colAntenna')
}

function fieldPlaceholder(field: EditableField): string {
  if (field === 'f') return t('passport.roll.phFreq')
  if (field === 'r') return t('passport.roll.phDevice')
  if (field === 'q') return t('passport.roll.phQth')
  return t('passport.roll.phAntenna')
}

function startCellEdit(idx: number, field: EditableField): void {
  const row = rollRows.value[idx]
  if (!row) return
  editingCell.value = { idx, field }
  editingValue.value = row[field] || ''
  void nextTick(() => {
    const el = Array.isArray(cellInputRef.value) ? cellInputRef.value[0] : cellInputRef.value
    el?.focus()
    el?.select()
  })
}

function commitCellEdit(save: boolean): void {
  const cell = editingCell.value
  if (!cell) return
  editingCell.value = null
  if (save) {
    const row = rollRows.value[cell.idx]
    if (row) {
      row[cell.field] = editingValue.value.trim()
      saveRollState()
    }
  }
}

function handleCellKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    commitCellEdit(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    commitCellEdit(false)
  }
}

function goSettings(): void {
  void router.push('/settings')
}

function initSelectedDevice(): void {
  if (passportDevices.value.length === 0) {
    selectedDeviceId.value = ''
    return
  }
  const active = settingsStore.activeAddress
  if (active?.sourceType === 'passport') {
    selectedDeviceId.value = active.id
    return
  }
  if (!passportDevices.value.some((d) => d.id === selectedDeviceId.value)) {
    selectedDeviceId.value = passportDevices.value[0]?.id || ''
  }
}

watch(
  passportDevices,
  () => {
    initSelectedDevice()
  },
  { immediate: true }
)

watch(
  selectedDeviceId,
  (id) => {
    passportStations.value = []
    showRelayModal.value = false
    if (!id) {
      deviceInfo.value = null
      resolvedGridAddress.value = ''
      stamps.value = []
      stopRollPolling()
      return
    }
    loadRollState(id)
    void refreshDeviceInfo(false)
    void loadStamps(false)
    if (rollStarted.value && activeTab.value === 'roll') {
      rollSince = null
      void pollRollStep()
    }
  },
  { immediate: true }
)

watch(activeTab, (tab) => {
  if (tab === 'roll' && rollStarted.value) {
    rollSince = null
    void pollRollStep()
  } else {
    stopRollPolling()
  }
})

onMounted(() => {
  clockTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 500)
})

onUnmounted(() => {
  stopRollPolling()
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
})
</script>

<style scoped>
.passport-view {
  height: 100%;
  overflow-y: auto;
  padding: 0.9rem 1rem;
  box-sizing: border-box;
}

.empty-device-state {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  text-align: center;
  color: var(--text-secondary);
}

.empty-device-state h3 {
  margin: 0;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.empty-device-state p {
  margin: 0;
  max-width: 380px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.passport-content {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.passport-card {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 8px;
  padding: 0.85rem 1rem;
}

/* ===== 顶部概览卡 ===== */
.hero-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.hero-station {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.device-select {
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 0.84rem;
}

.hero-callsign {
  font-size: 1.4rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--text-primary);
  line-height: 1.1;
}

.hero-grid-text {
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.hero-right {
  display: flex;
  align-items: center;
  gap: 1.1rem;
  flex-wrap: wrap;
}

.relay-row {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
}

.relay-label {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.relay-name {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-primary);
}

.relay-switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-container);
  color: var(--text-primary);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.relay-switch-btn:hover:not(:disabled) {
  border-color: var(--color-primary);
  background: var(--bg-table-hover);
}

.relay-switch-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.relay-arrow {
  font-size: 0.65rem;
  color: var(--text-secondary);
}

.relay-online {
  font-size: 0.88rem;
  font-weight: 600;
  color: #ff7a1a;
}

/* ===== 原独立按钮 Tab 切换 ===== */
.tab-bar {
  display: flex;
  gap: 0.5rem;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.tab-btn.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #fff;
}

.tab-count {
  font-size: 0.72rem;
  padding: 0.05rem 0.38rem;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.2);
}

.tab-btn.active .tab-count {
  background: rgba(255, 255, 255, 0.25);
}

.panel-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.toolbar-left,
.toolbar-right,
.roll-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.search-input,
.sort-select {
  padding: 0.38rem 0.65rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 0.84rem;
}

.search-input {
  width: 175px;
}

.summary-strip {
  display: flex;
  gap: 1.25rem;
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.summary-strip strong {
  color: var(--text-primary);
  margin-left: 0.25rem;
}

/* ===== 章册卡片网格（对齐老朋友页面卡片样式） ===== */
.old-friends-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 0.75rem;
}

.friend-card {
  background: var(--bg-friend-card);
  border: 1px solid var(--border-friend-card);
  border-radius: 8px;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  transition:
    transform 0.2s,
    box-shadow 0.2s;
  min-width: 0;
}

@media (hover: hover) and (pointer: fine) {
  .friend-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px var(--shadow-card);
  }
}

.friend-card.today-contact {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
}

.friend-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.friend-callsign {
  font-weight: 600;
  font-size: 1.1rem;
  color: var(--text-primary);
}

.contact-count {
  font-weight: normal;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.friend-time {
  font-size: 0.85rem;
  color: var(--text-secondary);
  line-height: 1.5;
  min-width: 0;
}

.friend-time .time-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (max-width: 1024px) {
  .old-friends-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

@media (max-width: 760px) {
  .old-friends-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 600px) {
  .old-friends-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 0.5rem;
  }

  .friend-card {
    padding: 0.6rem;
  }

  .friend-callsign {
    font-size: 1rem;
  }

  .friend-time {
    font-size: 0.8rem;
  }
}

/* ===== 点名台 ===== */
.roll-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.roll-stats {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.roll-stat {
  display: flex;
  align-items: baseline;
  gap: 0.3rem;
}

.roll-stat-label {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.roll-stat-val {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--text-primary);
}

.roll-stat-val.accent {
  color: #ff7a1a;
}

.roll-stat-unit {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.roll-status-pill {
  font-size: 0.74rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: var(--bg-table-hover);
  color: var(--text-secondary);
}

.roll-status-pill.running {
  background: rgba(61, 220, 132, 0.18);
  color: #22c55e;
  font-weight: 600;
}

.roll-status-pill.stopped {
  background: rgba(255, 122, 26, 0.16);
  color: #ff7a1a;
}

.inline-tip {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-light);
  border-radius: 6px;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.data-table th {
  text-align: left;
  padding: 0.55rem 0.75rem;
  background: var(--bg-table-header, var(--bg-container));
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.78rem;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}

.data-table td {
  padding: 0.52rem 0.75rem;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-primary);
  white-space: nowrap;
}

.data-table tbody tr:last-child td {
  border-bottom: none;
}

.data-table tbody tr:hover {
  background: var(--bg-table-hover);
}

.data-table tbody tr.hot,
.m-card.hot {
  background: rgba(255, 122, 26, 0.14);
  transition: background 1.5s ease-out;
}

.data-table th.col-num,
.data-table td.col-num {
  width: 1%;
  text-align: center;
}

.col-w-act {
  width: 38px;
}

.row-del-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
  transition:
    opacity 0.15s,
    color 0.15s,
    background 0.15s;
}

.row-del-btn:hover {
  opacity: 1;
  color: var(--color-danger, #ef4444);
  background: rgba(239, 68, 68, 0.1);
}

.callsign-cell {
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.dim {
  color: var(--text-secondary);
}

.roll-table {
  table-layout: fixed;
  min-width: 720px;
}

.col-w-idx {
  width: 46px;
}

.col-w-call {
  width: 112px;
}

.col-w-first {
  width: 96px;
}

.col-w-freq {
  width: 110px;
}

.col-w-device {
  width: 17%;
}

.col-w-qth {
  width: 24%;
}

.col-w-ant {
  width: 15%;
}

.col-w-cnt {
  width: 82px;
}

.editable-cell {
  position: relative;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}

.editable-cell:hover {
  background: var(--bg-table-hover);
  box-shadow: inset 0 0 0 1px var(--border-light);
}

.editable-cell.is-editing {
  background: var(--bg-table-hover);
}

.cell-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-text.is-hidden {
  visibility: hidden;
}

.cell-ph {
  color: var(--text-secondary);
  opacity: 0.55;
}

.cell-input {
  width: 100%;
  min-width: 0;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--color-primary);
  border-radius: 4px;
  background: var(--bg-container);
  color: var(--text-primary);
  font: inherit;
  outline: none;
  box-sizing: border-box;
}

.cell-input-overlay {
  position: absolute;
  inset: 3px 6px;
  width: calc(100% - 12px);
  height: calc(100% - 6px);
  padding: 0 0.4rem;
}

.empty-table {
  padding: 2.2rem 1rem;
  text-align: center;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.mobile-cards {
  display: none;
  flex-direction: column;
  gap: 0.55rem;
}

.m-card {
  border: 1px solid var(--border-light);
  border-radius: 6px;
  padding: 0.6rem 0.75rem;
  background: var(--bg-container);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.m-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.m-card-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.m-card-right {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.m-roll-val {
  min-height: 24px;
  display: flex;
  align-items: center;
}

.m-cell-input {
  height: 24px;
  padding: 0 0.35rem;
}

.m-time {
  font-size: 0.78rem;
}

.m-lbl {
  font-style: normal;
  font-size: 0.74rem;
  color: var(--text-secondary);
}

.m-roll-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.m-roll-field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.3rem 0.45rem;
  border-radius: 4px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  font-size: 0.8rem;
  cursor: pointer;
}

.btn-sm {
  padding: 0.36rem 0.72rem;
  font-size: 0.82rem;
}

.btn-text-danger {
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-danger, #ef4444);
  border-radius: 6px;
  cursor: pointer;
}

@media (max-width: 760px) {
  .passport-view {
    padding: 0.65rem;
  }

  .hero-main {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.55rem;
  }

  .desktop-only {
    display: none;
  }

  .mobile-cards {
    display: flex;
  }

  .search-input {
    width: 145px;
  }
}
</style>
