<template>
  <div class="dashboard-view">
    <section
      class="dashboard-hero"
      :class="{ active: Boolean(currentPrimarySpeaking), 'self-speaking': isOwnSpeaking }"
      @dblclick="emit('toggle-dashboard-fullscreen')"
    >
      <span
        v-if="displaySpeaker && config.heroElements.watermark"
        class="hero-watermark"
        aria-hidden="true"
      >
        {{ displaySpeaker.callsign }}
        <span class="hero-watermark-count">x{{ speakerContactCount }}</span>
      </span>

      <div
        v-if="config.heroElements['local-time'] || config.heroElements['utc-time']"
        class="speaker-clock"
      >
        <time v-if="config.heroElements['local-time']">{{ localTimeStr }}</time>
        <span
          v-if="config.heroElements['local-time'] && config.heroElements['utc-time']"
          class="speaker-clock-divider"
          >|</span
        >
        <time v-if="config.heroElements['utc-time']">{{ utcTimeStr }} UTC</time>
        <button
          type="button"
          class="dash-config-btn"
          :title="t('common.actions.edit')"
          @click.stop="showConfigDrawer = true"
        >
          &#9881;
        </button>
      </div>

      <div v-if="displaySpeaker" class="hero-content">
        <div class="hero-station">
          <div class="speaker-identity">
            <span
              v-if="config.heroElements.callsign"
              class="speaker-callsign"
              :class="{ idle: !currentPrimarySpeaking }"
            >
              {{ displaySpeaker.callsign }}
            </span>
            <span v-if="config.heroElements['contact-meta']" class="speaker-contact-meta">
              <span class="speaker-contact-count">x{{ speakerContactCount }}</span>
              <span v-if="isTodayContacted" class="speaker-contact-star">
                <img src="/img/star_2b50.webp" alt="" />
              </span>
            </span>
          </div>

          <div class="speaker-details">
            <span
              v-if="config.heroElements['server-name'] && displaySpeaker.relayName"
              class="detail-tag"
              >{{ displaySpeaker.relayName }}</span
            >
            <span v-if="config.heroElements.grid && displaySpeaker.grid" class="speaker-grid">{{
              displaySpeaker.grid
            }}</span>
            <span v-if="config.heroElements.address && speakingAddress" class="speaker-addr">{{
              speakingAddress
            }}</span>
          </div>
        </div>

        <div v-if="config.heroElements.duration" class="hero-metrics">
          <div class="duration-block">
            <span class="duration-label">{{
              currentPrimarySpeaking ? t('realtime.speaking.active') : t('realtime.speaking.idle')
            }}</span>
            <strong class="duration-value" :class="{ idle: !currentPrimarySpeaking }">
              {{ speakingDurationText }}
            </strong>
          </div>
        </div>
      </div>

      <div v-else class="hero-empty">
        <strong>{{ t('realtime.speaking.idle') }}</strong>
      </div>
    </section>

    <template v-for="panel in visiblePanels" :key="panel.id">
      <section v-if="panel.id === 'reachability-info'" class="dash-panel">
        <div class="panel-header">
          <h3>{{ t('dashboard.panels.reachabilityInfo') }}</h3>
        </div>
        <div class="station-info-grid">
          <template v-for="card in visibleStationCards" :key="card.id">
            <div
              v-if="card.id === 'station'"
              class="station-card clickable"
              @click="emit('open-channel-list')"
            >
              <div class="sc-label">{{ t('dashboard.cards.station') }}</div>
              <div class="sc-value">{{ currentStationName || '-' }}</div>
              <div v-if="hasFmoClient" class="sc-actions" @click.stop>
                <button type="button" class="fmo-btn fmo-btn-sm" @click="switchStation('prev')">
                  {{ t('realtime.station.prev') }}
                </button>
                <button
                  type="button"
                  class="fmo-btn fmo-btn-sm ml-btn"
                  @click="switchStation('next')"
                >
                  {{ t('realtime.station.next') }}
                </button>
              </div>
            </div>

            <div v-else-if="card.id === 'contact-stats'" class="station-card">
              <div class="sc-label">{{ t('dashboard.cards.contactStats') }}</div>
              <div class="sc-value">
                {{ stats?.todayCount ?? 0 }} / {{ stats?.totalCount ?? 0 }}
              </div>
              <div class="sc-sub">
                {{ t('logs.stats.uniqueCallsigns') }}: {{ stats?.uniqueCallsigns ?? 0 }}
              </div>
            </div>

            <div v-else-if="card.id === 'audio-control'" class="station-card">
              <div class="sc-label">{{ t('dashboard.cards.audioControl') }}</div>
              <div class="sc-actions">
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
                <button type="button" class="fmo-btn fmo-btn-sm ml-btn" @click="toggleMute">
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

            <div v-else-if="card.id === 'device'" class="station-card">
              <div class="sc-label">{{ t('dashboard.cards.device') }}</div>
              <div class="sc-value">{{ primarySource?.name || '-' }}</div>
              <div v-if="primaryCallsign" class="sc-sub">{{ primaryCallsign }}</div>
            </div>
          </template>
        </div>
      </section>

      <section v-else-if="panel.id === 'speaking-history'" class="dash-panel">
        <div class="panel-header">
          <h3>{{ t('dashboard.panels.speakingHistory') }} ({{ primaryHistory.length }})</h3>
        </div>
        <div v-if="primaryHistory.length === 0" class="empty-tip">
          {{ t('common.status.empty') }}
        </div>
        <div v-else class="history-cards">
          <button
            v-for="item in primaryHistory.slice(0, 24)"
            :key="`${item.callsign}-${item.lastSeenAt}`"
            type="button"
            class="mini-card"
            @click="selectedCallsign = item.callsign"
          >
            <span class="mini-cs">{{ item.callsign }}</span>
            <span class="mini-meta">{{ formatRelativeTime(item.lastSeenAt) }}</span>
          </button>
        </div>
      </section>

      <section v-else-if="panel.id === 'today-contacts'" class="dash-panel">
        <div class="panel-header">
          <h3>{{ t('dashboard.panels.todayContacts') }} ({{ todayLogs.length }})</h3>
        </div>
        <div v-if="todayLogs.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
        <div v-else class="history-cards">
          <button
            v-for="rec in todayLogs.slice(0, 24)"
            :key="rec.id"
            type="button"
            class="mini-card today-mini"
            @click="selectedCallsign = rec.toCallsign"
          >
            <span class="mini-cs">{{ rec.toCallsign }}</span>
            <span class="mini-meta">{{ rec.toGrid || rec.mode || '' }}</span>
          </button>
        </div>
      </section>
    </template>

    <BaseDrawer
      :visible="showConfigDrawer"
      :title="t('dashboard.title')"
      @close="showConfigDrawer = false"
    >
      <div class="drawer-section">
        <div v-for="item in config.layout" :key="item.id" class="pref-row">
          <label class="pref-check">
            <input type="checkbox" :checked="item.visible" @change="togglePanel(item.id)" />
            <span class="pref-name">{{ item.id }}</span>
          </label>
        </div>
      </div>
      <button type="button" class="fmo-btn" @click="resetLayout">
        {{ t('common.actions.reset') }}
      </button>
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
import {
  extractSourceCallsign,
  useBridge,
  useQsoStats,
  useRealtimeSpeaking,
  useSources
} from '@/bridge'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { formatRelativeTime } from '@/i18n/format'
import { resolveGridAddress } from '@/services/gridService'
import { BaseDrawer, useToast } from '@/ui/primitives'
import { CallsignHistoryDialog } from '@/ui/qso'

const emit = defineEmits<{
  (e: 'toggle-dashboard-fullscreen'): void
  (e: 'open-channel-list'): void
}>()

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

const displaySpeaker = computed(
  () => currentPrimarySpeaking.value || primaryHistory.value[0] || null
)

const primaryCallsign = computed(() =>
  primarySource.value ? extractSourceCallsign(primarySource.value) || '' : ''
)

const isOwnSpeaking = computed(() => {
  const cs = currentPrimarySpeaking.value?.callsign
  return Boolean(cs && primaryCallsign.value && cs === primaryCallsign.value)
})

const speakerContactCount = computed(() => {
  const cs = displaySpeaker.value?.callsign
  if (!cs || !stats.value) return 0
  const friend = stats.value.oldFriends.find((f) => f.callsign === cs)
  if (friend) return friend.count
  const top = stats.value.top20.find((x) => x.callsign === cs)
  return top ? top.count : 0
})

const isTodayContacted = computed(() => {
  const cs = displaySpeaker.value?.callsign
  if (!cs || !stats.value) return false
  const friend = stats.value.oldFriends.find((f) => f.callsign === cs)
  return Boolean(friend && friend.todayCount > 0)
})

const speakingDurationText = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return '00:00'
  const endMs = currentPrimarySpeaking.value ? now.value : sp.lastSeenAt
  const sec = Math.max(0, Math.floor((endMs - sp.startedAt) / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})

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
  () => displaySpeaker.value?.grid,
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
.dashboard-view {
  display: flex;
  flex-direction: column;
}

.dashboard-hero {
  position: relative;
  overflow: hidden;
  padding: 1rem 1.25rem;
  border: 1px solid var(--border-secondary);
  border-radius: 10px;
  background: linear-gradient(135deg, var(--bg-card), var(--bg-table-stripe));
  margin-bottom: 14px;
  cursor: default;
}

.dashboard-hero.active {
  background: linear-gradient(135deg, var(--bg-speaking-bar), var(--bg-card));
  border-color: var(--border-speaking-bar);
}

.dashboard-hero::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 4px;
  background: var(--text-disabled);
  content: '';
  z-index: 2;
}

.dashboard-hero.active::before {
  background: var(--color-speaking);
}

.hero-watermark {
  position: absolute;
  top: 0;
  right: 0.75rem;
  bottom: 0;
  display: flex;
  align-items: center;
  color: var(--text-primary);
  font-size: 5.5rem;
  font-weight: 800;
  line-height: 0.9;
  opacity: 0.045;
  pointer-events: none;
  text-transform: uppercase;
  white-space: nowrap;
  z-index: 0;
}

.hero-watermark-count {
  margin-left: 0.28em;
  text-transform: none;
}

.dashboard-hero.active .hero-watermark {
  color: var(--color-speaking);
  opacity: 0.08;
}

.speaker-clock {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-bottom: 0.5rem;
}

.speaker-clock-divider {
  margin: 0 0.5rem;
  opacity: 0.45;
}

.dash-config-btn {
  margin-left: 0.75rem;
  padding: 2px 6px;
  border: 1px solid var(--border-secondary);
  background: var(--bg-card);
  color: var(--text-secondary);
  border-radius: 6px;
  font-size: 0.85rem;
}

.hero-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
}

.speaker-identity {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
}

.speaker-callsign {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 2.6rem;
  font-weight: 800;
  color: var(--color-speaking);
  line-height: 1.1;
}

.speaker-callsign.idle {
  color: var(--text-primary);
}

.speaker-contact-meta {
  display: inline-flex;
  align-items: center;
  margin-left: 0.65rem;
}

.speaker-contact-count {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 1rem;
  color: var(--text-tertiary);
}

.speaker-contact-star img {
  width: 20px;
  height: 20px;
  margin-left: 4px;
  display: block;
}

.speaker-details {
  margin-top: 0.5rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.detail-tag {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  margin-right: 8px;
}

.speaker-grid {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  margin-right: 8px;
  font-weight: 600;
}

.duration-block {
  text-align: right;
}

.duration-label {
  display: block;
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.duration-value {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 1.8rem;
  color: var(--color-speaking);
}

.duration-value.idle {
  color: var(--text-secondary);
}

.hero-empty {
  position: relative;
  z-index: 1;
  padding: 1.5rem 0;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 1.15rem;
}

.dash-panel {
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  border-radius: 10px;
  padding: 0.9rem 1.1rem;
  margin-bottom: 14px;
}

.panel-header h3 {
  margin: 0 0 0.75rem 0;
  font-size: 0.96rem;
  font-weight: 600;
  color: var(--text-primary);
}

.station-info-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.station-card {
  flex: 1 1 210px;
  margin: 6px;
  padding: 0.85rem 1rem;
  border-radius: 8px;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
}

.station-card.clickable {
  cursor: pointer;
}

.station-card.clickable:hover {
  border-color: var(--theme-accent-primary);
}

.sc-label {
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.sc-value {
  margin-top: 4px;
  font-size: 1.1rem;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.sc-sub {
  margin-top: 3px;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.sc-actions {
  margin-top: 8px;
  display: flex;
  align-items: center;
}

.ml-btn {
  margin-left: 6px;
}

.vol-slider {
  width: 100%;
  margin-top: 8px;
}

.history-cards {
  display: flex;
  flex-wrap: wrap;
  margin: -4px;
}

.mini-card {
  margin: 4px;
  padding: 0.45rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}

.mini-card:hover {
  border-color: var(--theme-accent-primary);
}

.today-mini {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
}

.mini-cs {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  font-size: 0.86rem;
}

.mini-meta {
  margin-left: 6px;
  font-size: 0.75rem;
  color: var(--text-tertiary);
}

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

.drawer-section {
  margin-bottom: 14px;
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
}
</style>
