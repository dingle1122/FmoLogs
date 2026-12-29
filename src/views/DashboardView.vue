<template>
  <DashboardShell
    :unsupported="isPassportDevice"
    :unsupported-title="t('dashboard.unsupported.title')"
    :unsupported-hint="t('dashboard.unsupported.hint')"
    :unsupported-action-text="t('dashboard.unsupported.goPassport')"
    @unsupported-action="goPassport"
  >
    <template #unsupported-icon>
      <svg
        viewBox="0 0 24 24"
        width="48"
        height="48"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    </template>

    <DashboardHeroCard
      :speaker="heroSpeaker"
      :is-active="isDisplaySpeakerActive"
      :self-speaking="isOwnSpeaking"
      :elements="heroElements"
      :local-iso="currentLocalIso"
      :utc-iso="currentUtcIso"
      :local-time-text="currentLocalTimeText"
      :utc-time-text="currentUtcTimeText"
      :geo-text="displaySpeakerGeoText"
      :geo-bearing="displaySpeakerBearing"
      :duration-label="heroDurationLabel"
      :duration-text="heroDurationText"
      :duration-variant="heroDurationVariant"
      :own-callsign="heroOwnCallsign"
      :empty-title="heroEmptyTitle"
      :empty-subtitle="heroEmptyText"
      @dblclick-fullscreen="$emit('toggle-dashboard-fullscreen')"
    >
      <template #contact-badge>
        <span
          v-if="
            displaySpeaker &&
            displaySpeaker.callsign !== selectedFromCallsign &&
            todayContactedCallsigns.has(displaySpeaker.callsign)
          "
          class="speaker-contact-star"
        >
          <img src="/img/star_2b50.webp" alt="" />
        </span>
      </template>
    </DashboardHeroCard>

    <DashboardHeroElementsEditor
      v-if="isEditingLayout"
      :options="dashboardHeroElementOptions"
      :model-value="heroElements"
      @toggle="(id, visible) => settingsStore.setDashboardHeroElementVisible(id, visible)"
    />

    <template v-for="panel in dashboardLayout" :key="panel.id">
      <FmoReachabilityPanel
        v-if="panel.visible && panel.id === 'reachability-info'"
        :cards="stationInfoCards"
        :hidden-cards="hiddenStationInfoCardItems"
        :coordinate-rows="coordinateRows"
        :radio-freq-text="formatFrequency(radioProfile.freq)"
        :radio-height-text="formatHeight(radioProfile.height)"
        :radio-ant-text="radioProfile.ant"
        :today-logs="todayLogs"
        :total-logs="totalLogs"
        :unique-callsigns="uniqueCallsigns"
        :screen-mode-text="screenModeText"
        :screen-mode-toggle-text="screenModeToggleText"
        :screen-mode-loading="screenModeLoading"
        :screen-mode-setting="screenModeSetting"
        :editing="isEditingLayout"
        :can-move-up="!isFirstDashboardPanel(panel.id)"
        :can-move-down="!isLastDashboardPanel(panel.id)"
        @move-up="settingsStore.moveDashboardPanel(panel.id, -1)"
        @move-down="settingsStore.moveDashboardPanel(panel.id, 1)"
        @hide="settingsStore.setDashboardPanelVisible(panel.id, false)"
        @open-channel-list="$emit('open-channel-list')"
        @move-card="(id, delta) => settingsStore.moveDashboardStationInfoCard(id, delta)"
        @hide-card="(id) => settingsStore.setDashboardStationInfoCardVisible(id, false)"
        @restore-card="(id) => settingsStore.setDashboardStationInfoCardVisible(id, true)"
        @refresh-screen-mode="refreshScreenMode"
        @toggle-screen-mode="toggleScreenMode"
        @toggle-audio="toggleDashboardAudio"
        @adjust-audio-volume="adjustDashboardAudioVolume"
        @toggle-audio-mute="toggleDashboardAudioMute"
      />

      <FmoRecentSpeakingPanel
        v-else-if="panel.visible && panel.id === 'recent-speaking'"
        :events="recentSpeakingEventItems"
        :editing="isEditingLayout"
        :can-move-up="!isFirstDashboardPanel(panel.id)"
        :can-move-down="!isLastDashboardPanel(panel.id)"
        @move-up="settingsStore.moveDashboardPanel(panel.id, -1)"
        @move-down="settingsStore.moveDashboardPanel(panel.id, 1)"
        @hide="settingsStore.setDashboardPanelVisible(panel.id, false)"
        @select="(callsign) => $emit('show-callsign-records', callsign)"
      />

      <DashboardSpeakingHistoryPanel
        v-else-if="panel.visible && panel.id === 'speaking-history'"
        :items="speakingHistoryItems"
        :editing="isEditingLayout"
        :can-move-up="!isFirstDashboardPanel(panel.id)"
        :can-move-down="!isLastDashboardPanel(panel.id)"
        @move-up="settingsStore.moveDashboardPanel(panel.id, -1)"
        @move-down="settingsStore.moveDashboardPanel(panel.id, 1)"
        @hide="settingsStore.setDashboardPanelVisible(panel.id, false)"
        @select="(record) => $emit('show-callsign-records', record.callsign)"
      >
        <template #card-badge="{ item }">
          <span
            v-if="!item.isSelf && todayContactedCallsigns.has(item.callsign)"
            class="history-contact-star"
          >
            <img class="star-img" src="/img/star_2b50.webp" alt="" />
          </span>
        </template>
        <template #card-meta="{ item }">
          <div class="history-meta">
            <span v-if="item.raw.serverName" class="detail-tag">{{ item.raw.serverName }}</span>
            <span class="history-address">{{ historyAddressMap[item.callsign] || '' }}</span>
          </div>
        </template>
      </DashboardSpeakingHistoryPanel>

      <FmoTodayContactsPanel
        v-else-if="panel.visible && panel.id === 'today-contacts'"
        :records="todayContactItems"
        :editing="isEditingLayout"
        :can-move-up="!isFirstDashboardPanel(panel.id)"
        :can-move-down="!isLastDashboardPanel(panel.id)"
        @move-up="settingsStore.moveDashboardPanel(panel.id, -1)"
        @move-down="settingsStore.moveDashboardPanel(panel.id, 1)"
        @hide="settingsStore.setDashboardPanelVisible(panel.id, false)"
        @select="(callsign) => $emit('show-callsign-records', callsign)"
      />
    </template>

    <DashboardHiddenBar
      v-if="isEditingLayout && hiddenDashboardPanelItems.length > 0"
      :label="t('dashboard.actions.hiddenPanels')"
      :items="hiddenDashboardPanelItems"
      @restore="(id) => settingsStore.setDashboardPanelVisible(id, true)"
    />

    <DashboardLayoutFooter
      :editing="isEditingLayout"
      @start-edit="isEditingLayout = true"
      @finish-edit="isEditingLayout = false"
      @reset="resetLayoutAndFinishEditing"
    />
  </DashboardShell>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, inject, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { storeToRefs } from 'pinia'
import { useSpeakingStatusStore } from '../stores/speakingStore'
import { useAudioPlayerStore } from '../stores/audioPlayerStore'
import { useSettingsStore } from '../stores/settingsStore'
import { formatTimeAgo, formatDurationMmSs } from '../components/home/constants'
import {
  formatCompactLocalDateTime,
  formatDateTime,
  formatUtcDateString,
  getTodayUtcDateString,
  unixSecondsToDate
} from '@/utils/dateTime'
import {
  bearingToDirection,
  calcBearing,
  formatCoordinate,
  formatDistanceKm,
  gridToLatLng,
  haversineDistance,
  latLngToGrid,
  splitCoordinate
} from '@/utils/geo'
import { useDashboardClock } from '@/composables/useDashboardClock'
import { useGridAddressLookup } from '@/composables/useGridAddressLookup'
import { queryQsoRecordsPage, getFmoDeviceConfig } from '@/bridge'
import { normalizeHost } from '../utils/urlUtils'
import DashboardShell from '@/components/dashboard/base/DashboardShell.vue'
import DashboardHeroElementsEditor from '@/components/dashboard/base/DashboardHeroElementsEditor.vue'
import DashboardHiddenBar from '@/components/dashboard/base/DashboardHiddenBar.vue'
import DashboardLayoutFooter from '@/components/dashboard/base/DashboardLayoutFooter.vue'
import DashboardHeroCard from '@/components/dashboard/DashboardHeroCard.vue'
import DashboardSpeakingHistoryPanel from '@/components/dashboard/DashboardSpeakingHistoryPanel.vue'
import FmoReachabilityPanel from '@/components/dashboard/fmo/FmoReachabilityPanel.vue'
import FmoRecentSpeakingPanel from '@/components/dashboard/fmo/FmoRecentSpeakingPanel.vue'
import FmoTodayContactsPanel from '@/components/dashboard/fmo/FmoTodayContactsPanel.vue'

const props = defineProps({
  todayLogs: {
    type: Number,
    default: 0
  },
  totalLogs: {
    type: Number,
    default: 0
  },
  uniqueCallsigns: {
    type: Number,
    default: 0
  }
})

defineEmits(['show-callsign-records', 'open-channel-list', 'toggle-dashboard-fullscreen'])

const router = useRouter()
const speakingStore = useSpeakingStatusStore()
const audioStore = useAudioPlayerStore()
const settingsStore = useSettingsStore()
const { now, currentLocalIso, currentUtcIso, currentLocalTimeText, currentUtcTimeText } =
  useDashboardClock()
const { resolveGrid } = useGridAddressLookup()

const isPassportDevice = computed(() => settingsStore.activeSourceType === 'passport')

function goPassport() {
  router.push('/passport')
}

const isEditingLayout = ref(false)

const dashboardPanelLabels = computed(() => ({
  'reachability-info': t('dashboard.panels.reachabilityInfo'),
  'recent-speaking': t('dashboard.panels.recentSpeaking'),
  'speaking-history': t('dashboard.panels.speakingHistory'),
  'today-contacts': t('dashboard.panels.todayContacts')
}))

const stationInfoCardLabels = computed(() => ({
  station: t('dashboard.cards.station'),
  'contact-stats': t('dashboard.cards.contactStats'),
  device: t('dashboard.cards.device'),
  'radio-setup': t('dashboard.cards.radioSetup'),
  coordinate: t('dashboard.cards.coordinate'),
  grid: t('dashboard.cards.grid'),
  'audio-control': t('dashboard.cards.audioControl'),
  'screen-mode': t('dashboard.cards.screenMode')
}))

const dashboardHeroElementOptions = computed(() => [
  { id: 'local-time', label: t('dashboard.hero.elements.localTime') },
  { id: 'utc-time', label: t('dashboard.hero.elements.utcTime') },
  { id: 'watermark', label: t('dashboard.hero.elements.watermark') },
  { id: 'callsign', label: t('dashboard.hero.elements.callsign') },
  { id: 'contact-meta', label: t('dashboard.hero.elements.contactMeta') },
  { id: 'server-name', label: t('dashboard.hero.elements.serverName') },
  { id: 'grid', label: t('dashboard.hero.elements.grid') },
  { id: 'address', label: t('dashboard.hero.elements.address') },
  { id: 'geo', label: t('dashboard.hero.elements.geo') },
  { id: 'duration', label: t('dashboard.hero.elements.duration') }
])

const selectedFromCallsign = inject('selectedFromCallsign', ref(''))
const fmoAddress = inject('fmoAddress', ref(''))
const protocol = inject('protocol', ref('ws'))
const {
  isPlaying: isAudioPlaying,
  isMuted: isAudioMuted,
  hostMuted: isAudioHostMuted
} = storeToRefs(audioStore)

const myLat = ref(null)
const myLng = ref(null)
const myGridAddress = ref('')
const radioProfile = reactive({
  deviceName: '',
  freq: '',
  ant: '',
  height: ''
})
const screenMode = ref(null)
const screenModeLoading = ref(false)
const screenModeSetting = ref(false)

const historyAddressMap = reactive({})
const todayContactAddressMap = reactive({})
const todayContactRecords = ref([])
let stationInfoRequestId = 0
let screenModeRequestId = 0

// ========== 计算属性 ==========

const currentSpeakerRecord = computed(() => {
  return speakingStore.speakingHistory.find((h) => !h.endTime) || null
})

const currentOwnSpeakerRecord = computed(() => {
  const ownCallsign = selectedFromCallsign.value
  if (!ownCallsign) return null
  return currentSpeakerRecord.value?.callsign === ownCallsign ? currentSpeakerRecord.value : null
})

const isAnyoneSpeaking = computed(() => !!currentSpeakerRecord.value)
const isOwnSpeaking = computed(() => !!currentOwnSpeakerRecord.value)

const displaySpeaker = computed(() => {
  const history = speakingStore.speakingHistory
  const ownCallsign = selectedFromCallsign.value
  const isOwnRecord = (record) => ownCallsign && record?.callsign === ownCallsign

  if (currentSpeakerRecord.value && !isOwnRecord(currentSpeakerRecord.value)) {
    return currentSpeakerRecord.value
  }

  return history.find((h) => !isOwnRecord(h)) || null
})

const isDisplaySpeakerActive = computed(() => {
  return (
    isAnyoneSpeaking.value &&
    currentSpeakerRecord.value?.callsign === displaySpeaker.value?.callsign
  )
})

const hasAnySpeakingHistory = computed(() => speakingStore.speakingHistory.length > 0)

const heroEmptyTitle = computed(() =>
  isOwnSpeaking.value
    ? t('dashboard.hero.selfSpeaking')
    : hasAnySpeakingHistory.value
      ? t('dashboard.hero.noRemoteSpeaker')
      : t('dashboard.hero.noSpeaker')
)

const heroEmptyText = computed(() =>
  isOwnSpeaking.value ? t('dashboard.hero.waitReplyHint') : t('dashboard.hero.newSpeakerHint')
)

const heroOwnCallsign = computed(
  () => currentOwnSpeakerRecord.value?.callsign || selectedFromCallsign.value
)

const displaySpeakerAddress = ref('')
const hasMyCoordinate = computed(() => Number.isFinite(myLat.value) && Number.isFinite(myLng.value))

const displaySpeakerDistance = computed(() => {
  if (!displaySpeaker.value?.grid || !hasMyCoordinate.value) return ''
  const coords = gridToLatLng(displaySpeaker.value.grid)
  if (!coords) return ''
  return formatDistanceKm(haversineDistance(myLat.value, myLng.value, coords.lat, coords.lng))
})

const displaySpeakerBearing = computed(() => {
  if (!displaySpeaker.value?.grid || !hasMyCoordinate.value) return null
  const coords = gridToLatLng(displaySpeaker.value.grid)
  if (!coords) return null
  const bearing = calcBearing(myLat.value, myLng.value, coords.lat, coords.lng)
  return Number.isFinite(bearing) ? bearing : null
})

const displaySpeakerGeoText = computed(() => {
  if (displaySpeakerBearing.value === null || !displaySpeakerDistance.value) return ''
  const deg = displaySpeakerBearing.value
  return `${bearingToDirection(deg)} ${Math.round(deg)}° ${displaySpeakerDistance.value}`
})

const myCoordinateText = computed(() => {
  if (myLat.value === null || myLng.value === null) return ''
  return `${formatCoordinate(myLat.value)}\n${formatCoordinate(myLng.value)}`
})

const coordinateRows = computed(() => {
  if (myLat.value === null || myLng.value === null) return []
  return [
    { key: 'longitude', ...splitCoordinate(myLng.value) },
    { key: 'latitude', ...splitCoordinate(myLat.value) }
  ]
})

const myGrid = computed(() => {
  if (myLat.value === null || myLng.value === null) return ''
  return latLngToGrid(myLat.value, myLng.value)
})

const speakingDuration = ref('00:00')
const ownSpeakingDuration = ref('00:00')
let durationTimer = null

const heroSpeaker = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return null
  return {
    callsign: sp.callsign,
    contactCount: contactCounts.value.get(sp.callsign) || 0,
    serverName: sp.serverName || '',
    grid: sp.grid || '',
    address: displaySpeakerAddress.value || ''
  }
})

const heroDurationLabel = computed(() => {
  if (isOwnSpeaking.value && !isDisplaySpeakerActive.value) {
    return t('dashboard.hero.selfSpeaking')
  }
  return isDisplaySpeakerActive.value
    ? t('dashboard.hero.durationActive')
    : t('dashboard.hero.durationIdle')
})

const heroDurationVariant = computed(() => {
  if (isDisplaySpeakerActive.value) return 'active'
  if (isOwnSpeaking.value) return 'self'
  return 'idle'
})

const heroDurationText = computed(() => {
  if (isDisplaySpeakerActive.value) return speakingDuration.value
  if (isOwnSpeaking.value) return ownSpeakingDuration.value
  if (displaySpeaker.value?.endTime) {
    return formatDurationMmSs(displaySpeaker.value.endTime - displaySpeaker.value.startTime)
  }
  return ''
})

function resetLayoutAndFinishEditing() {
  settingsStore.resetDashboardLayout()
  isEditingLayout.value = false
}

const displayHistory = computed(() => {
  if (speakingStore.allSpeakingHistories?.length > 0) {
    return speakingStore.allSpeakingHistories
  }
  return speakingStore.speakingHistory
})

const todayContactedCallsigns = computed(() => settingsStore.todayContactedCallsigns)
const contactCounts = computed(() => settingsStore.contactCounts)
const displayHistoryEvents = computed(() => speakingStore.allHistoryEvents)
const dashboardLayout = computed(() => settingsStore.dashboardLayout)
const dashboardStationInfoLayout = computed(() => settingsStore.dashboardStationInfoLayout)
const heroElements = computed(() => settingsStore.dashboardHeroElements)

const hiddenDashboardPanelItems = computed(() =>
  dashboardLayout.value
    .filter((panel) => !panel.visible)
    .map((panel) => ({
      id: panel.id,
      label: dashboardPanelLabels.value[panel.id]
    }))
)

const hiddenStationInfoCardItems = computed(() =>
  dashboardStationInfoLayout.value
    .filter((card) => !card.visible)
    .map((card) => ({
      id: card.id,
      label: stationInfoCardLabels.value[card.id]
    }))
)

const todayContactsPanelVisible = computed(
  () => dashboardLayout.value.find((panel) => panel.id === 'today-contacts')?.visible !== false
)
const recentSpeakingPanelVisible = computed(
  () => dashboardLayout.value.find((panel) => panel.id === 'recent-speaking')?.visible !== false
)
const speakingHistoryPanelVisible = computed(
  () => dashboardLayout.value.find((panel) => panel.id === 'speaking-history')?.visible !== false
)
const reachabilityPanelVisible = computed(
  () => dashboardLayout.value.find((panel) => panel.id === 'reachability-info')?.visible !== false
)
const shouldLoadStationInfo = computed(
  () => reachabilityPanelVisible.value || (heroElements.value.geo && !!displaySpeaker.value)
)

const screenModeText = computed(() => {
  if (screenMode.value === 1) return t('dashboard.screenMode.standby')
  if (screenMode.value === 0) return t('dashboard.screenMode.standard')
  return ''
})
const screenModeToggleText = computed(() => {
  if (screenMode.value === 1) return t('dashboard.screenMode.switchToStandard')
  if (screenMode.value === 0) return t('dashboard.screenMode.switchToStandby')
  return t('dashboard.screenMode.switchMode')
})
const dashboardAudioTitle = computed(() => {
  if (!isAudioPlaying.value) return t('dashboard.audio.idle')
  if (isAudioMuted.value || isAudioHostMuted.value) return t('dashboard.audio.mutedPlaying')
  return t('dashboard.audio.playing')
})
const dashboardAudioActionText = computed(() =>
  isAudioPlaying.value ? t('dashboard.audio.stop') : t('dashboard.audio.play')
)
const dashboardAudioMuteText = computed(() =>
  isAudioMuted.value ? t('dashboard.audio.unmute') : t('dashboard.audio.mute')
)
const dashboardAudioStatus = computed(() => {
  if (!fmoAddress.value) return 'disabled'
  return isAudioPlaying.value ? 'playing' : 'idle'
})
const dashboardAudioVolumeText = computed(
  () => `${String(settingsStore.audioVolume).padStart(3, '0')}%`
)

const stationInfoCards = computed(() => {
  const serverInfo = speakingStore.primaryServerInfo
  const cards = {
    station: {
      id: 'station',
      title: t('dashboard.cards.station'),
      value: serverInfo?.name || '',
      icon: 'station'
    },
    'contact-stats': {
      id: 'contact-stats',
      title: t('dashboard.cards.contactStats'),
      value: `${props.todayLogs}/${props.totalLogs}\n${t('dashboard.labels.peopleCount', { count: props.uniqueCallsigns })}`,
      icon: 'contacts'
    },
    device: {
      id: 'device',
      title: t('dashboard.cards.device'),
      value: radioProfile.deviceName,
      icon: 'radio'
    },
    'radio-setup': {
      id: 'radio-setup',
      title: t('dashboard.cards.radioSetupTitle'),
      value: [
        [formatFrequency(radioProfile.freq), formatHeight(radioProfile.height)]
          .filter(Boolean)
          .join(' '),
        radioProfile.ant
      ]
        .filter(Boolean)
        .join('\n'),
      icon: 'frequency'
    },
    coordinate: {
      id: 'coordinate',
      title: t('dashboard.cards.coordinate'),
      value: myCoordinateText.value,
      icon: 'coordinate'
    },
    grid: {
      id: 'grid',
      title: t('dashboard.cards.grid'),
      value: [myGrid.value, myGridAddress.value].filter(Boolean).join('  '),
      icon: 'grid'
    },
    'audio-control': {
      id: 'audio-control',
      title: t('dashboard.cards.audioControl'),
      value: dashboardAudioTitle.value,
      actionText: dashboardAudioActionText.value,
      muteText: dashboardAudioMuteText.value,
      muted: isAudioMuted.value,
      muteDisabled: !isAudioPlaying.value,
      status: dashboardAudioStatus.value,
      active: isAudioPlaying.value,
      disabled: !fmoAddress.value,
      volumeText: dashboardAudioVolumeText.value,
      volumeDownDisabled: settingsStore.audioVolume <= 0,
      volumeUpDisabled: settingsStore.audioVolume >= 200,
      icon: 'audio'
    },
    'screen-mode': {
      id: 'screen-mode',
      title: t('dashboard.cards.screenMode'),
      value: screenModeText.value,
      icon: 'screen-mode'
    }
  }

  return dashboardStationInfoLayout.value
    .filter((item) => item.visible)
    .map((item) => cards[item.id])
    .filter((item) => item && (item.id === 'audio-control' || item.value !== ''))
})

const recentSpeakingEventItems = computed(() =>
  displayHistoryEvents.value.map((event) => ({
    callsign: event.callsign,
    utcTime: event.utcTime,
    count: contactCounts.value.get(event.callsign) || 0,
    isSelf: event.callsign === selectedFromCallsign.value,
    todayContacted: todayContactedCallsigns.value.has(event.callsign),
    address: historyAddressMap[event.callsign] || '',
    timeText: formatCompactLocalDateTime(unixSecondsToDate(event.utcTime), { now: now.value })
  }))
)

const speakingHistoryItems = computed(() =>
  displayHistory.value.map((record, index) => {
    const active = !record.endTime
    const duration = formatDurationMmSs((record.endTime || now.value) - record.startTime)
    const statusText = active ? t('dashboard.labels.speaking') : formatTimeAgo(record.endTime)
    return {
      key: `${record.callsign}-${record.startTime}-${index}`,
      callsign: record.callsign,
      countText: `x${contactCounts.value.get(record.callsign) || 0}`,
      active,
      isSelf: record.callsign === selectedFromCallsign.value,
      summaryText: `${statusText} ${duration}`,
      raw: record
    }
  })
)

const todayContactItems = computed(() =>
  todayContactRecords.value.map((record, index) => ({
    key: `${record.timestamp}-${record.toCallsign}-${index}`,
    callsign: record.toCallsign,
    count: contactCounts.value.get(record.toCallsign) || 0,
    serviceName: record.relayName || t('dashboard.labels.unknownService'),
    address: getTodayContactAddress(record),
    timeText: formatDateTime(unixSecondsToDate(record.timestamp), { dateFormat: 'MM-DD' })
  }))
)

// ========== 方法 ==========

function isFirstDashboardPanel(id) {
  return dashboardLayout.value.filter((panel) => panel.visible)[0]?.id === id
}

function isLastDashboardPanel(id) {
  const visiblePanels = dashboardLayout.value.filter((panel) => panel.visible)
  return visiblePanels[visiblePanels.length - 1]?.id === id
}

async function toggleDashboardAudio() {
  if (!fmoAddress.value) return

  await audioStore.toggleAudio(fmoAddress.value, protocol.value, settingsStore.audioVolume)
  await settingsStore.setAudioPlaying(isAudioPlaying.value)

  if (isAudioPlaying.value && !isAudioMuted.value) {
    await audioStore.setVolume(settingsStore.audioVolume)
    await audioStore.resumeAudio().catch(() => {})
  }
}

async function adjustDashboardAudioVolume(delta) {
  const nextVolume = Math.max(0, Math.min(200, Number(settingsStore.audioVolume) + delta))
  if (nextVolume === settingsStore.audioVolume) return

  await settingsStore.setAudioVolume(nextVolume)

  if (isAudioPlaying.value && !isAudioMuted.value) {
    await audioStore.setVolume(nextVolume)
  }
}

async function toggleDashboardAudioMute() {
  if (!isAudioPlaying.value) return

  if (isAudioMuted.value) {
    await audioStore.unmuteAudio(settingsStore.audioVolume)
  } else {
    await audioStore.muteAudio()
  }
}

function formatHeight(value) {
  if (value === '' || value === null || value === undefined) return ''
  const text = String(value).trim()
  return /[a-zA-Z米]$/.test(text) ? text : `${text}m`
}

function formatFrequency(value) {
  if (value === '' || value === null || value === undefined) return ''
  const numericValue = Number(String(value).replace(/[^\d.-]/g, ''))
  if (!Number.isFinite(numericValue)) return String(value).trim()
  return `${numericValue.toFixed(3)} MHz`
}

async function loadHistoryAddresses(records) {
  for (const record of records) {
    if (record.grid && !historyAddressMap[record.callsign]) {
      historyAddressMap[record.callsign] = await resolveGrid(record.grid)
    }
  }
}

function getTodayContactAddress(record) {
  if (!record?.toGrid) return ''
  return todayContactAddressMap[record.toGrid] || record.toGrid
}

async function loadTodayContactAddresses(records) {
  for (const record of records) {
    if (record.toGrid && todayContactAddressMap[record.toGrid] === undefined) {
      todayContactAddressMap[record.toGrid] = await resolveGrid(record.toGrid)
    }
  }
}

let todayContactRecordsRequestId = 0

async function loadTodayContactRecords() {
  const requestId = ++todayContactRecordsRequestId
  if (!todayContactsPanelVisible.value) {
    todayContactRecords.value = []
    return
  }

  const targetCallsign = selectedFromCallsign.value
  if (!targetCallsign) {
    todayContactRecords.value = []
    return
  }

  try {
    const result = await queryQsoRecordsPage(1, 999999, '', targetCallsign, getTodayUtcDateString())
    if (requestId !== todayContactRecordsRequestId || targetCallsign !== selectedFromCallsign.value)
      return
    const todayUtcDate = getTodayUtcDateString()
    todayContactRecords.value = (result.data || []).filter((record) => {
      return formatUtcDateString(unixSecondsToDate(record.timestamp)) === todayUtcDate
    })
    await loadTodayContactAddresses(todayContactRecords.value)
  } catch (error) {
    if (requestId !== todayContactRecordsRequestId) return
    console.error('加载今日通联记录失败:', error)
    todayContactRecords.value = []
  }
}

function normalizeScreenMode(value) {
  const mode = Number(value)
  return mode === 0 || mode === 1 ? mode : null
}

async function refreshScreenMode() {
  const requestId = ++screenModeRequestId
  screenModeLoading.value = true

  try {
    if (
      !reachabilityPanelVisible.value ||
      !fmoAddress.value ||
      !settingsStore.activeCapabilities.deviceConfig
    ) {
      screenMode.value = null
      return
    }

    const host = normalizeHost(fmoAddress.value)
    const deviceConfig = getFmoDeviceConfig(host, protocol.value)
    const result = await deviceConfig.getScreenMode()
    if (requestId !== screenModeRequestId) return

    screenMode.value = normalizeScreenMode(result?.mode)
  } catch {
    if (requestId === screenModeRequestId) screenMode.value = null
  } finally {
    if (requestId === screenModeRequestId) screenModeLoading.value = false
  }
}

async function toggleScreenMode() {
  if (
    screenMode.value === null ||
    screenModeSetting.value ||
    !settingsStore.activeCapabilities.deviceConfig
  ) {
    return
  }

  const targetMode = screenMode.value === 1 ? 0 : 1
  screenModeSetting.value = true

  try {
    const host = normalizeHost(fmoAddress.value)
    const deviceConfig = getFmoDeviceConfig(host, protocol.value)
    const result = await deviceConfig.setScreenMode(targetMode)
    if (Number(result?.result) === 0) {
      await refreshScreenMode()
    }
  } catch {
    screenMode.value = null
  } finally {
    screenModeSetting.value = false
  }
}

async function loadStationInfo() {
  const requestId = ++stationInfoRequestId
  radioProfile.deviceName = ''
  radioProfile.freq = ''
  radioProfile.ant = ''
  radioProfile.height = ''
  myLat.value = null
  myLng.value = null
  myGridAddress.value = ''
  screenMode.value = null

  if (
    !shouldLoadStationInfo.value ||
    !fmoAddress.value ||
    !settingsStore.activeCapabilities.deviceConfig
  ) {
    return
  }

  try {
    const host = normalizeHost(fmoAddress.value)
    const deviceConfig = getFmoDeviceConfig(host, protocol.value)

    const [deviceResult, freqResult, antResult, heightResult, coordinateResult, screenModeResult] =
      await Promise.allSettled([
        deviceConfig.getUserPhyDeviceName(),
        deviceConfig.getUserPhyFreq(),
        deviceConfig.getUserPhyAnt(),
        deviceConfig.getUserPhyAntHeight(),
        deviceConfig.getCoordinate(),
        deviceConfig.getScreenMode()
      ])

    if (requestId !== stationInfoRequestId) return

    if (deviceResult.status === 'fulfilled') {
      radioProfile.deviceName = String(deviceResult.value?.deviceName ?? '').trim()
    }
    if (freqResult.status === 'fulfilled') {
      radioProfile.freq = String(freqResult.value?.freq ?? '').trim()
    }
    if (antResult.status === 'fulfilled') {
      radioProfile.ant = String(antResult.value?.ant ?? '').trim()
    }
    if (heightResult.status === 'fulfilled') {
      radioProfile.height = String(heightResult.value?.height ?? '').trim()
    }
    if (screenModeResult.status === 'fulfilled') {
      screenMode.value = normalizeScreenMode(screenModeResult.value?.mode)
    }

    const coord = coordinateResult.status === 'fulfilled' ? coordinateResult.value : null
    const latitude = Number(coord?.latitude ?? coord?.lat)
    const longitude = Number(coord?.longitude ?? coord?.lng ?? coord?.lon)
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      myLat.value = latitude
      myLng.value = longitude
    }
  } catch {
    // 服务器不可达或不支持可达性信息接口
  }
}

function updateSpeakingDuration() {
  if (currentSpeakerRecord.value && !currentSpeakerRecord.value.endTime) {
    speakingDuration.value = formatDurationMmSs(Date.now() - currentSpeakerRecord.value.startTime)
  }
  if (currentOwnSpeakerRecord.value && !currentOwnSpeakerRecord.value.endTime) {
    ownSpeakingDuration.value = formatDurationMmSs(
      Date.now() - currentOwnSpeakerRecord.value.startTime
    )
  } else {
    ownSpeakingDuration.value = '00:00'
  }
}

let displaySpeakerAddressRequestId = 0

async function updateDisplaySpeakerAddress() {
  const requestId = ++displaySpeakerAddressRequestId
  const targetGrid = displaySpeaker.value?.grid
  if (targetGrid) {
    const address = await resolveGrid(targetGrid)
    if (requestId !== displaySpeakerAddressRequestId || displaySpeaker.value?.grid !== targetGrid) {
      return
    }
    displaySpeakerAddress.value = address
  } else {
    displaySpeakerAddress.value = ''
  }
}

// ========== 生命周期 ==========

onMounted(() => {
  updateSpeakingDuration()
  durationTimer = setInterval(updateSpeakingDuration, 1000)
})

onUnmounted(() => {
  if (durationTimer) clearInterval(durationTimer)
})

watch(
  [displayHistory, recentSpeakingPanelVisible, speakingHistoryPanelVisible],
  ([records, recentVisible, historyVisible]) => {
    if ((recentVisible || historyVisible) && records?.length > 0) loadHistoryAddresses(records)
  },
  { immediate: true }
)

watch(
  [selectedFromCallsign, todayContactsPanelVisible],
  () => {
    loadTodayContactRecords()
  },
  { immediate: true }
)

watch(
  () => settingsStore.contactCounts,
  () => {
    loadTodayContactRecords()
  }
)

watch(displaySpeaker, () => updateDisplaySpeakerAddress(), { immediate: true })

watch([fmoAddress, protocol, shouldLoadStationInfo], () => loadStationInfo(), {
  immediate: true
})

watch(
  [myGrid, reachabilityPanelVisible],
  async ([grid, panelVisible]) => {
    if (!panelVisible || !grid) {
      myGridAddress.value = ''
      return
    }
    const address = await resolveGrid(grid)
    if (grid === myGrid.value) myGridAddress.value = address
  },
  { immediate: true }
)
</script>

<style scoped>
.speaker-contact-star {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.4rem;
  width: clamp(1.9rem, 4.4vw, 2.95rem);
  height: 2.4rem;
  height: clamp(1.9rem, 4.4vw, 2.95rem);
  line-height: 1;
}

.speaker-contact-star img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.history-contact-star {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 1.18rem;
  height: 1.18rem;
  line-height: 1;
}

.star-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.history-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 3 + 0.2rem);
  margin-top: 0;
  font-size: 0.78rem;
  line-height: 1.25;
  overflow: hidden;
}

.history-meta .detail-tag {
  display: block;
  width: 100%;
  max-width: 100%;
  padding: 0;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-address {
  display: -webkit-box;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 2);
  max-width: 100%;
  color: var(--text-tertiary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

@media (max-width: 760px) {
  .speaker-contact-star {
    width: 2.1rem;
    width: clamp(1.9rem, 8vw, 2.35rem);
    height: 2.1rem;
    height: clamp(1.9rem, 8vw, 2.35rem);
  }
}
</style>
