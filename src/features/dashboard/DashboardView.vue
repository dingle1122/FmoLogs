<template>
  <div class="dashboard-view">
    <div class="dash-header">
      <h2 class="page-title">{{ t('dashboard.title') }}</h2>
      <div class="dash-tools">
        <button type="button" class="fmo-btn fmo-btn-sm" @click="showConfigDrawer = true">
          {{ t('common.actions.edit') }}
        </button>
      </div>
    </div>

    <!-- Hero Clock & Speaking Card -->
    <div class="hero-card fmo-card" :class="{ 'hero-speaking': Boolean(currentPrimarySpeaking) }">
      <div class="hero-clocks">
        <div v-if="config.heroElements['local-time']" class="clock-item">
          <span class="clock-label">LOCAL</span>
          <span class="clock-value">{{ localTimeStr }}</span>
        </div>
        <div v-if="config.heroElements['utc-time']" class="clock-item">
          <span class="clock-label">UTC</span>
          <span class="clock-value">{{ utcTimeStr }}</span>
        </div>
      </div>

      <div class="hero-main">
        <div v-if="currentPrimarySpeaking && config.heroElements.callsign" class="hero-callsign">
          {{ currentPrimarySpeaking.callsign }}
        </div>
        <div v-else class="hero-idle">{{ t('realtime.speaking.idle') }}</div>
        <div v-if="currentPrimarySpeaking" class="hero-meta">
          <span v-if="config.heroElements.grid && currentPrimarySpeaking.grid" class="meta-tag">
            {{ currentPrimarySpeaking.grid }}
          </span>
          <span v-if="config.heroElements.address && speakingAddress" class="meta-tag">
            {{ speakingAddress }}
          </span>
          <span
            v-if="config.heroElements['server-name'] && currentPrimarySpeaking.relayName"
            class="meta-tag"
          >
            {{ currentPrimarySpeaking.relayName }}
          </span>
        </div>
      </div>
    </div>

    <!-- Ordered Panels -->
    <template v-for="panel in visiblePanels" :key="panel.id">
      <!-- Reachability & Station Info Cards -->
      <section v-if="panel.id === 'reachability-info'" class="dash-section fmo-card">
        <h3 class="section-title">{{ t('dashboard.panels.reachabilityInfo') }}</h3>
        <div class="info-cards-grid">
          <template v-for="card in visibleStationCards" :key="card.id">
            <div v-if="card.id === 'contact-stats'" class="info-card">
              <div class="info-card-title">{{ t('dashboard.cards.contactStats') }}</div>
              <div class="info-card-val">
                {{ stats?.todayCount ?? 0 }} / {{ stats?.totalCount ?? 0 }}
              </div>
            </div>

            <div v-else-if="card.id === 'station'" class="info-card">
              <div class="info-card-title">{{ t('dashboard.cards.station') }}</div>
              <div class="info-card-val">{{ currentStationName || '-' }}</div>
              <div v-if="hasFmoClient" class="card-inline-btns">
                <button type="button" class="fmo-btn fmo-btn-sm" @click="switchStation('prev')">
                  {{ t('realtime.station.prev') }}
                </button>
                <button
                  type="button"
                  class="fmo-btn fmo-btn-sm next-btn"
                  @click="switchStation('next')"
                >
                  {{ t('realtime.station.next') }}
                </button>
              </div>
            </div>

            <div v-else-if="card.id === 'audio-control'" class="info-card">
              <div class="info-card-title">{{ t('dashboard.cards.audioControl') }}</div>
              <div class="card-inline-btns">
                <button
                  type="button"
                  class="fmo-btn fmo-btn-sm"
                  :class="{ 'fmo-btn-primary': playState === 'playing' }"
                  :disabled="!audioUrl"
                  @click="togglePlay"
                >
                  {{
                    playState === 'playing' ? t('realtime.audio.stop') : t('realtime.audio.play')
                  }}
                </button>
                <button type="button" class="fmo-btn fmo-btn-sm next-btn" @click="toggleMute">
                  {{ muted ? t('realtime.audio.unmute') : t('realtime.audio.mute') }}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="200"
                :value="volume"
                class="vol-slider"
                @input="setVolume(Number(($event.target as HTMLInputElement).value))"
              />
            </div>

            <div v-else-if="card.id === 'device'" class="info-card">
              <div class="info-card-title">{{ t('dashboard.cards.device') }}</div>
              <div class="info-card-val">{{ primarySource?.name || '-' }}</div>
            </div>
          </template>
        </div>
      </section>

      <!-- 1h Speaking History -->
      <section v-else-if="panel.id === 'speaking-history'" class="dash-section fmo-card">
        <h3 class="section-title">
          {{ t('dashboard.panels.speakingHistory') }} ({{ primaryHistory.length }})
        </h3>
        <div v-if="primaryHistory.length === 0" class="empty-tip">
          {{ t('common.status.empty') }}
        </div>
        <div v-else class="chip-list">
          <button
            v-for="item in primaryHistory.slice(0, 24)"
            :key="`${item.callsign}-${item.lastSeenAt}`"
            type="button"
            class="speaking-chip"
            @click="selectedCallsign = item.callsign"
          >
            <strong>{{ item.callsign }}</strong>
            <span class="chip-time">{{ formatRelativeTime(item.lastSeenAt) }}</span>
          </button>
        </div>
      </section>

      <!-- Today Contacts -->
      <section v-else-if="panel.id === 'today-contacts'" class="dash-section fmo-card">
        <h3 class="section-title">
          {{ t('dashboard.panels.todayContacts') }} ({{ todayLogs.length }})
        </h3>
        <div v-if="todayLogs.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
        <div v-else class="chip-list">
          <CallsignBadge
            v-for="rec in todayLogs.slice(0, 24)"
            :key="rec.id"
            :callsign="rec.toCallsign"
            highlight
            class="today-badge"
            @select="selectedCallsign = $event"
          />
        </div>
      </section>
    </template>

    <!-- Layout Config Drawer -->
    <BaseDrawer
      :visible="showConfigDrawer"
      :title="t('dashboard.title')"
      @close="showConfigDrawer = false"
    >
      <div class="drawer-section">
        <h4 class="drawer-sub">{{ t('dashboard.panels.reachabilityInfo') }}</h4>
        <div v-for="item in config.layout" :key="item.id" class="pref-row">
          <label class="pref-check">
            <input type="checkbox" :checked="item.visible" @change="togglePanel(item.id)" />
            <span class="pref-name">{{ item.id }}</span>
          </label>
        </div>
      </div>

      <div class="drawer-section">
        <button type="button" class="fmo-btn" @click="resetLayout">
          {{ t('common.actions.reset') }}
        </button>
      </div>
    </BaseDrawer>

    <CallsignHistoryDialog
      :visible="Boolean(selectedCallsign)"
      :callsign="selectedCallsign"
      @close="selectedCallsign = ''"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  DEFAULT_DASHBOARD_HERO_ELEMENTS,
  DEFAULT_DASHBOARD_LAYOUT,
  DEFAULT_DASHBOARD_STATION_INFO_LAYOUT,
  type DashboardConfig,
  type DashboardPanelId
} from '@fmologs/app-data'
import { FmoSourceClient, FmoStationControl } from '@fmologs/adapter-fmo'
import { formatUtcDate, type StandardQsoRecord } from '@fmologs/qso-core'
import { useBridge, useQsoStats, useRealtimeSpeaking, useSources } from '@/bridge'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { formatRelativeTime } from '@/i18n/format'
import { resolveGridAddress } from '@/services/gridService'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { BaseDrawer, useToast } from '@/ui/primitives'
import { CallsignBadge, CallsignHistoryDialog } from '@/ui/qso'

const bridge = useBridge()
const { primarySource, viewScope } = useSources()
const { stats, refresh: refreshStats } = useQsoStats()
const { currentPrimarySpeaking, primaryHistory } = useRealtimeSpeaking()
const { playState, volume, muted, audioUrl, loadPreferences, togglePlay, setVolume, toggleMute } =
  useAudioPlayer()
const toast = useToast()

const showConfigDrawer = ref(false)
const selectedCallsign = ref('')
const speakingAddress = ref('')
const currentStationName = ref('')
const todayLogs = ref<StandardQsoRecord[]>([])
const now = ref(Date.now())

const config = ref<DashboardConfig>({
  layout: DEFAULT_DASHBOARD_LAYOUT.map((i) => ({ ...i })),
  stationInfoLayout: DEFAULT_DASHBOARD_STATION_INFO_LAYOUT.map((i) => ({ ...i })),
  heroElements: { ...DEFAULT_DASHBOARD_HERO_ELEMENTS }
})

const visiblePanels = computed(() => config.value.layout.filter((p) => p.visible))
const visibleStationCards = computed(() => config.value.stationInfoLayout.filter((c) => c.visible))

const hasFmoClient = computed(() => {
  const id = primarySource.value?.id
  if (!id) return false
  return bridge.engine.connections.getClient(id) instanceof FmoSourceClient
})

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

const localTimeStr = computed(() => {
  const d = new Date(now.value)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
})

const utcTimeStr = computed(() => {
  const d = new Date(now.value)
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
})

async function loadTodayLogs() {
  const today = formatUtcDate(Math.floor(Date.now() / 1000))
  const callsigns = viewScope.activeQueryCallsigns.value
  const page = await bridge.engine.queryPage({
    fromCallsigns: callsigns.length > 0 ? callsigns : undefined,
    startUtcDate: today,
    endUtcDate: today,
    page: 1,
    pageSize: 50
  })
  todayLogs.value = page.items
}

async function switchStation(dir: 'prev' | 'next') {
  const id = primarySource.value?.id
  if (!id) return
  const client = bridge.engine.connections.getClient(id)
  if (!(client instanceof FmoSourceClient)) return
  try {
    const ctrl = new FmoStationControl(client)
    if (dir === 'prev') await ctrl.prevStation()
    else await ctrl.nextStation()
    toast.success(t('realtime.station.switchTitle'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function togglePanel(id: DashboardPanelId) {
  const next = {
    ...config.value,
    layout: config.value.layout.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p))
  }
  config.value = await bridge.appData.dashboard.save(next)
}

async function resetLayout() {
  config.value = await bridge.appData.dashboard.reset()
}

watch(
  () => currentPrimarySpeaking.value?.grid,
  async (grid) => {
    if (!grid) {
      speakingAddress.value = ''
      return
    }
    const addr = await resolveGridAddress(grid)
    speakingAddress.value = addr
      ? [addr.province, addr.city, addr.district].filter(Boolean).join(' ')
      : ''
  },
  { immediate: true }
)

watch(
  () => bridge.dataRevision.value,
  () => {
    if (bridge.initialized.value) void loadTodayLogs()
  }
)

let timer: ReturnType<typeof setInterval> | null = null
let unsubStation: (() => void) | null = null

onMounted(async () => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)

  unsubStation = bridge.engine.events.on('realtime:station', (ev) => {
    if (ev.sourceId === primarySource.value?.id && ev.name) {
      currentStationName.value = ev.name
    }
  })

  await bridge.init()
  config.value = await bridge.appData.dashboard.load()
  await loadPreferences()
  await Promise.all([refreshStats(), loadTodayLogs()])
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
  if (unsubStation) unsubStation()
})
</script>

<style scoped>
.dash-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.page-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.hero-card {
  padding: 18px 20px;
  margin-bottom: 14px;
}

.hero-speaking {
  background: var(--bg-speaking-bar);
  border-color: var(--border-speaking-bar);
}

.hero-clocks {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.clock-label {
  font-size: 0.72rem;
  margin-right: 6px;
  color: var(--text-tertiary);
}

.hero-main {
  margin-top: 12px;
  text-align: center;
}

.hero-callsign {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 2.2rem;
  font-weight: 700;
  color: var(--color-speaking);
}

.hero-idle {
  font-size: 1.1rem;
  color: var(--text-tertiary);
}

.hero-meta {
  margin-top: 8px;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
}

.meta-tag {
  margin: 2px 6px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  font-size: 0.8rem;
}

.dash-section {
  padding: 14px 16px;
  margin-bottom: 14px;
}

.section-title {
  margin: 0 0 10px 0;
  font-size: 0.98rem;
  font-weight: 600;
}

.info-cards-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.info-card {
  flex: 1 1 200px;
  margin: 6px;
  padding: 12px;
  border-radius: 10px;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
}

.info-card-title {
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.info-card-val {
  margin-top: 4px;
  font-size: 1.05rem;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.card-inline-btns {
  margin-top: 8px;
  display: flex;
  align-items: center;
}

.next-btn {
  margin-left: 8px;
}

.vol-slider {
  width: 100%;
  margin-top: 8px;
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  margin: -4px;
}

.speaking-chip {
  margin: 4px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.82rem;
  cursor: pointer;
}

.chip-time {
  margin-left: 6px;
  font-size: 0.72rem;
  color: var(--text-tertiary);
}

.today-badge {
  margin: 4px;
}

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.85rem;
}

.drawer-section {
  margin-bottom: 16px;
}

.drawer-sub {
  margin: 0 0 8px 0;
  font-size: 0.9rem;
}

.pref-row {
  padding: 6px 0;
}

.pref-check {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.pref-name {
  margin-left: 8px;
  font-size: 0.88rem;
}
</style>
