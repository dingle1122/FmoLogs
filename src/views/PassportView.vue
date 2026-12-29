<template>
  <DashboardShell
    :unsupported="passportDevices.length === 0"
    :unsupported-title="t('passport.noDeviceTitle')"
    :unsupported-hint="t('passport.noDeviceHint')"
    :unsupported-action-text="t('passport.goSettings')"
    @unsupported-action="goSettings"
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
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <circle cx="12" cy="10" r="3.5" />
        <line x1="8.5" y1="10" x2="15.5" y2="10" />
        <line x1="8" y1="17" x2="16" y2="17" />
      </svg>
    </template>

    <!-- ===== 1. Hero 发言面板 ===== -->
    <DashboardHeroCard
      :speaker="heroSpeaker"
      :is-active="isSpeakerActive"
      :elements="heroElements"
      :has-clock-prefix="passportDevices.length > 1"
      :local-iso="currentLocalIso"
      :utc-iso="currentUtcIso"
      :local-time-text="currentLocalTimeText"
      :utc-time-text="currentUtcTimeText"
      :geo-text="displaySpeakerGeoText"
      :geo-bearing="displaySpeakerBearing"
      :duration-label="
        isSpeakerActive ? t('dashboard.hero.durationActive') : t('dashboard.hero.durationIdle')
      "
      :duration-text="speakerDurationText"
      :duration-variant="isSpeakerActive ? 'active' : 'idle'"
      :empty-title="t('dashboard.hero.noSpeaker')"
      :empty-subtitle="deviceInfo?.relay || t('passport.info.speakingIdle')"
      @dblclick-fullscreen="$emit('toggle-dashboard-fullscreen')"
    >
      <template v-if="passportDevices.length > 1" #clock-prefix>
        <select
          v-model="selectedDeviceId"
          class="hero-device-select"
          :aria-label="t('passport.deviceSelect')"
          @dblclick.stop
        >
          <option v-for="dev in passportDevices" :key="dev.id" :value="dev.id">
            {{ dev.name }}
          </option>
        </select>
      </template>

      <template #contact-badge>
        <button
          v-if="displaySpeaker && displaySpeakerStampEntry"
          type="button"
          class="speaker-stamp-badge"
          :class="{
            idle: !isSpeakerActive,
            stale: displaySpeakerStampStale
          }"
          :title="displaySpeakerStampEntry.id"
          @click.stop="openHeroStampPreview"
          @dblclick.stop
        >
          <PassportStampGraphic
            variant="badge"
            :image-url="getStampEntryImageUrl(displaySpeaker.call, displaySpeakerStampEntry)"
            :shapes="getBuiltinPassportStampShapes(displaySpeakerStampEntry.id)"
            :svg-layout="displaySpeakerStampSvg"
            :alt="displaySpeakerStampEntry.id"
            @image-error="markStampImageFailed(displaySpeaker.call)"
          />
        </button>
      </template>

      <template #details-extra>
        <template v-if="displaySpeaker">
          <span v-if="heroElements.address && displaySpeaker.qth" class="speaker-qth">
            <svg class="inline-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>{{ displaySpeaker.qth }}</span>
          </span>
          <span v-if="heroElements['server-name'] && displaySpeaker.device">{{
            displaySpeaker.device
          }}</span>
          <span v-if="heroElements['server-name'] && displaySpeaker.freq" class="speaker-freq"
            >{{ displaySpeaker.freq }}&nbsp;MHz</span
          >
        </template>
      </template>
    </DashboardHeroCard>

    <DashboardHeroElementsEditor
      v-if="isEditingLayout"
      :options="heroElementOptions"
      :model-value="heroElements"
      @toggle="(id, visible) => setHeroElementVisible(id as PassportHeroElementId, visible)"
    />

    <!-- ===== 可排序/可隐藏的模块列表 ===== -->
    <template v-for="panel in passportLayout" :key="panel.id">
      <!-- ===== 2. 通联可达信息 ===== -->
      <PassportReachabilityPanel
        v-if="panel.visible && panel.id === 'info-cards'"
        :device-info="deviceInfo"
        :resolved-grid-address="resolvedGridAddress"
        :stamp-count="stamps.length"
        :total-hits="totalAllStampHits"
        :relay-switching="relaySwitching"
        :editing="isEditingLayout"
        :can-move-up="!isFirstPanel(panel.id)"
        :can-move-down="!isLastPanel(panel.id)"
        @open-relay-modal="openRelayModal"
        @move-up="movePanel(panel.id, -1)"
        @move-down="movePanel(panel.id, 1)"
        @hide="setPanelVisible(panel.id, false)"
      />

      <!-- ===== 3. 发言历史 ===== -->
      <DashboardSpeakingHistoryPanel
        v-else-if="panel.visible && panel.id === 'speaking-history'"
        :items="speakingHistoryItems"
        :editing="isEditingLayout"
        :allow-self-click="true"
        :can-move-up="!isFirstPanel(panel.id)"
        :can-move-down="!isLastPanel(panel.id)"
        @move-up="movePanel(panel.id, -1)"
        @move-down="movePanel(panel.id, 1)"
        @hide="setPanelVisible(panel.id, false)"
        @select="(record) => openStampPreviewByCall(record.call)"
      >
        <template #card-meta="{ item }">
          <div class="history-meta">
            <span v-if="item.raw.relay" class="detail-tag">{{ item.raw.relay }}</span>
            <div v-if="item.raw.grid || item.raw.freq" class="history-tags-row">
              <span v-if="item.raw.grid" class="history-grid-tag">{{
                item.raw.grid.toUpperCase()
              }}</span>
              <span v-if="item.raw.freq" class="history-freq-tag"
                >{{ item.raw.freq }}&nbsp;MHz</span
              >
            </div>
            <div v-if="getGridAddress(item.raw.grid)" class="history-loc">
              {{ getGridAddress(item.raw.grid) }}
            </div>
            <div v-if="item.raw.qth || item.raw.device" class="history-qth">
              <span
                v-if="item.raw.qth"
                class="history-qth-part"
                :class="{ 'has-next': Boolean(item.raw.device) }"
                ><span class="history-icon-pair"
                  ><svg class="history-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" /></svg
                  >{{ splitFirstChar(item.raw.qth)[0] }}</span
                >{{ splitFirstChar(item.raw.qth)[1] }}</span
              ><wbr v-if="item.raw.qth && item.raw.device" /><span
                v-if="item.raw.device"
                class="history-device-part"
                ><span class="history-icon-pair"
                  ><svg class="history-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="6" y="7" width="12" height="14" rx="2" />
                    <path d="M9 7V3M10 12h4M10 16h4" /></svg
                  >{{ splitFirstChar(item.raw.device)[0] }}</span
                >{{ splitFirstChar(item.raw.device)[1] }}</span
              >
            </div>
          </div>
        </template>
      </DashboardSpeakingHistoryPanel>

      <!-- ===== 4. 章册记录 ===== -->
      <PassportStampsPanel
        v-else-if="panel.visible && panel.id === 'stamps'"
        :total-count="stamps.length"
        :filtered-count="filteredStamps.length"
        :total-hits="totalAllStampHits"
        :displayed-items="stampCardItems"
        :remaining-count="remainingStampsCount"
        :loading="stampsLoading"
        :progress="stampsProgress"
        :search="stampSearch"
        :sort="stampSort"
        :editing="isEditingLayout"
        :can-move-up="!isFirstPanel(panel.id)"
        :can-move-down="!isLastPanel(panel.id)"
        @refresh="loadStamps(true)"
        @export-csv="exportStampsCsv"
        @update:search="(val) => (stampSearch = val)"
        @update:sort="(val) => (stampSort = val)"
        @select="openStampPreviewByCall"
        @image-error="markStampImageFailed"
        @load-more="loadMoreStamps"
        @show-all="showAllStamps"
        @move-up="movePanel(panel.id, -1)"
        @move-down="movePanel(panel.id, 1)"
        @hide="setPanelVisible(panel.id, false)"
      />

      <!-- ===== 5. 点名台 ===== -->
      <PassportRollPanel
        v-else-if="panel.visible && panel.id === 'roll'"
        :rows="rollRows"
        :started="rollStarted"
        :zero="rollZero"
        :elapsed-text="formattedElapsed"
        :reset-key="selectedDeviceId"
        :editing="isEditingLayout"
        :can-move-up="!isFirstPanel(panel.id)"
        :can-move-down="!isLastPanel(panel.id)"
        @toggle="toggleRoll"
        @export-csv="exportRollCsv"
        @clear="clearRollRows"
        @add-manual="addManualRollCall"
        @update-cell="updateRollCell"
        @remove-row="removeRollRow"
        @move-up="movePanel(panel.id, -1)"
        @move-down="movePanel(panel.id, 1)"
        @hide="setPanelVisible(panel.id, false)"
      />
    </template>

    <DashboardHiddenBar
      v-if="isEditingLayout && hiddenPanelItems.length > 0"
      :label="t('dashboard.actions.hiddenPanels')"
      :items="hiddenPanelItems"
      @restore="(id) => setPanelVisible(id as PassportPanelId, true)"
    />

    <DashboardLayoutFooter
      :editing="isEditingLayout"
      @start-edit="isEditingLayout = true"
      @finish-edit="isEditingLayout = false"
      @reset="resetLayoutAndFinish"
    />

    <!-- Passport 信道切换弹框 -->
    <Teleport to="body">
      <StationListModal
        v-if="showRelayModal"
        :visible="showRelayModal"
        :station-list="passportStations"
        :current-station="currentPassportStation"
        :loading="relayListLoading"
        :importing="relaySwitching"
        :allow-import="false"
        :show-pinned-summary="false"
        @close="showRelayModal = false"
        @refresh="loadPassportStations"
        @select="handleSelectRelay"
      />
    </Teleport>

    <!-- 印章放大预览弹框 -->
    <PassportStampPreviewModal
      :callsign="stampPreviewCall"
      :display-call="stampPreviewCall ? getStampSvgCallText(stampPreviewCall) : ''"
      :image-url="stampPreviewCall ? getStampCardImageUrl(stampPreviewCall) : null"
      :shapes="stampPreviewCall ? getStampCardSvgShapes(stampPreviewCall) : []"
      :svg-layout="stampPreviewStampSvg"
      @close="closeStampPreview"
      @image-error="stampPreviewCall && markStampImageFailed(stampPreviewCall)"
    />
  </DashboardShell>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { normalizePassportCallsign } from '@fmologs/adapter-passport'
import type {
  PassportInfoResponse,
  PassportQsoEvent,
  PassportRollEvent,
  PassportSourceClient,
  PassportStampItem,
  PassportStationItem
} from '@fmologs/adapter-passport'
import { getBridge, getPooledFmoClient } from '@/bridge'
import { t } from '@/i18n'
import { useSettingsStore } from '@/stores/settingsStore'
import { useSpeakingStatusStore } from '@/stores/speakingStore'
import { usePassportStampsStore } from '@/stores/passportStampsStore'
import {
  getBuiltinPassportStampShapes,
  getPassportStampSvgTextLayout,
  isBuiltinPassportStampId,
  type PassportResolvedStampIcon,
  type PassportStampSvgShape,
  type PassportStampSvgTextLayout
} from '@/utils/passportStampIcons'
import { formatDateTime, unixSecondsToDate } from '@/utils/dateTime'
import { buildCsvContent } from '@/utils/csvExport'
import {
  bearingToDirection,
  calcBearing,
  formatDistanceKm,
  gridToLatLng,
  haversineDistance
} from '@/utils/geo'
import { useDashboardClock } from '@/composables/useDashboardClock'
import { useGridAddressLookup } from '@/composables/useGridAddressLookup'
import {
  formatDurationMmSs,
  formatTimeAgo,
  formatTimestampMinute
} from '@/components/home/constants'
const StationListModal = defineAsyncComponent(
  () => import('@/components/home/modals/StationListModal.vue')
)
import toast from '@/composables/useToast'
import confirmDialog from '@/composables/useConfirm'
import { registerModal, useModalBackHandler } from '@/composables/useModalBackHandler'
import DashboardShell from '@/components/dashboard/base/DashboardShell.vue'
import DashboardHeroElementsEditor from '@/components/dashboard/base/DashboardHeroElementsEditor.vue'
import DashboardHiddenBar from '@/components/dashboard/base/DashboardHiddenBar.vue'
import DashboardLayoutFooter from '@/components/dashboard/base/DashboardLayoutFooter.vue'
import DashboardHeroCard from '@/components/dashboard/DashboardHeroCard.vue'
import DashboardSpeakingHistoryPanel from '@/components/dashboard/DashboardSpeakingHistoryPanel.vue'
import PassportReachabilityPanel from '@/components/dashboard/passport/PassportReachabilityPanel.vue'
import PassportStampsPanel, {
  type StampSortKey
} from '@/components/dashboard/passport/PassportStampsPanel.vue'
import PassportStampGraphic from '@/components/dashboard/passport/PassportStampGraphic.vue'
import PassportStampPreviewModal from '@/components/dashboard/passport/PassportStampPreviewModal.vue'
import PassportRollPanel, {
  type PassportRollRow,
  type RollEditableField
} from '@/components/dashboard/passport/PassportRollPanel.vue'

const emit = defineEmits(['toggle-dashboard-fullscreen', 'open-channel-list'])

type PassportPanelId = 'info-cards' | 'speaking-history' | 'stamps' | 'roll'
type PassportHeroElementId =
  | 'local-time'
  | 'utc-time'
  | 'watermark'
  | 'callsign'
  | 'contact-meta'
  | 'server-name'
  | 'grid'
  | 'address'
  | 'geo'
  | 'duration'

interface PassportPanelLayout {
  id: PassportPanelId
  visible: boolean
}

const DEFAULT_PASSPORT_LAYOUT: PassportPanelLayout[] = [
  { id: 'info-cards', visible: true },
  { id: 'speaking-history', visible: true },
  { id: 'stamps', visible: true },
  { id: 'roll', visible: true }
]

const DEFAULT_HERO_ELEMENTS: Record<PassportHeroElementId, boolean> = {
  'local-time': true,
  'utc-time': true,
  watermark: true,
  callsign: true,
  'contact-meta': true,
  'server-name': true,
  grid: true,
  address: true,
  geo: true,
  duration: true
}

const LAYOUT_LS_KEY = 'fmologs_passport_layout_v1'
const HERO_LS_KEY = 'fmologs_passport_hero_v1'
const SPEAKING_META_LS_PREFIX = 'fmologs_passport_speaking_meta_v1:'
const SPEAKING_HISTORY_TTL_MS = 60 * 60 * 1000

function loadPassportLayout(): PassportPanelLayout[] {
  try {
    const raw = localStorage.getItem(LAYOUT_LS_KEY)
    if (!raw) return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
    const known = new Set<PassportPanelId>(['info-cards', 'speaking-history', 'stamps', 'roll'])
    const list: PassportPanelLayout[] = []
    for (const item of parsed) {
      if (item && known.has(item.id) && !list.some((p) => p.id === item.id)) {
        list.push({ id: item.id, visible: item.visible !== false })
      }
    }
    for (const def of DEFAULT_PASSPORT_LAYOUT) {
      if (!list.some((p) => p.id === def.id)) {
        if (def.id === 'speaking-history') {
          const infoIdx = list.findIndex((p) => p.id === 'info-cards')
          list.splice(infoIdx >= 0 ? infoIdx + 1 : 0, 0, { ...def })
        } else {
          list.push({ ...def })
        }
      }
    }
    return list
  } catch {
    return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
  }
}

function loadHeroElements(): Record<PassportHeroElementId, boolean> {
  try {
    const raw = localStorage.getItem(HERO_LS_KEY)
    if (!raw) return { ...DEFAULT_HERO_ELEMENTS }
    const parsed = JSON.parse(raw)
    const legacyDetails = parsed?.details !== false
    return {
      'local-time': parsed?.['local-time'] !== false,
      'utc-time': parsed?.['utc-time'] !== false,
      watermark: parsed?.watermark !== false,
      callsign: parsed?.callsign !== false,
      'contact-meta': parsed?.['contact-meta'] !== false,
      'server-name':
        parsed?.['server-name'] !== undefined ? parsed['server-name'] !== false : legacyDetails,
      grid: parsed?.grid !== undefined ? parsed.grid !== false : legacyDetails,
      address: parsed?.address !== undefined ? parsed.address !== false : legacyDetails,
      geo: parsed?.geo !== undefined ? parsed.geo !== false : legacyDetails,
      duration: parsed?.duration !== false
    }
  } catch {
    return { ...DEFAULT_HERO_ELEMENTS }
  }
}

interface PassportSpeakingRecord {
  call: string
  relay: string
  freq: string
  device: string
  qth: string
  grid?: string
  stampId?: string
  blessing?: string
  startTime: number
  endTime: number | null
}

const router = useRouter()
const settingsStore = useSettingsStore()
const speakingStore = useSpeakingStatusStore()
const passportStampsStore = usePassportStampsStore()
const {
  now: nowTick,
  currentLocalIso,
  currentUtcIso,
  currentLocalTimeText,
  currentUtcTimeText
} = useDashboardClock()
const { resolveGrid, ensureGrid, getGridAddress } = useGridAddressLookup()

const passportDevices = computed(() =>
  settingsStore.addressList.filter((a) => a.sourceType === 'passport')
)

const selectedDeviceId = ref<string>('')
const selectedDevice = computed(
  () => passportDevices.value.find((d) => d.id === selectedDeviceId.value) || null
)

// ===== 布局编辑 =====
const isEditingLayout = ref(false)
const passportLayout = ref<PassportPanelLayout[]>(loadPassportLayout())
const heroElements = ref<Record<PassportHeroElementId, boolean>>(loadHeroElements())

const panelLabels = computed<Record<PassportPanelId, string>>(() => ({
  'info-cards': t('dashboard.panels.reachabilityInfo'),
  'speaking-history': t('dashboard.panels.speakingHistory'),
  stamps: t('passport.tabs.stamps'),
  roll: t('passport.tabs.roll')
}))

const heroElementOptions = computed<Array<{ id: PassportHeroElementId; label: string }>>(() => [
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

const visiblePanels = computed(() => passportLayout.value.filter((p) => p.visible))
const hiddenPanelItems = computed(() =>
  passportLayout.value
    .filter((p) => !p.visible)
    .map((p) => ({
      id: p.id,
      label: panelLabels.value[p.id]
    }))
)

function persistLayout(): void {
  try {
    localStorage.setItem(LAYOUT_LS_KEY, JSON.stringify(passportLayout.value))
    localStorage.setItem(HERO_LS_KEY, JSON.stringify(heroElements.value))
  } catch {
    /* ignore */
  }
}

function isFirstPanel(id: PassportPanelId): boolean {
  return visiblePanels.value[0]?.id === id
}

function isLastPanel(id: PassportPanelId): boolean {
  return visiblePanels.value[visiblePanels.value.length - 1]?.id === id
}

function movePanel(id: PassportPanelId, delta: -1 | 1): void {
  const list = [...passportLayout.value]
  const curIdx = list.findIndex((p) => p.id === id)
  if (curIdx === -1) return
  let targetIdx = curIdx + delta
  while (targetIdx >= 0 && targetIdx < list.length && !list[targetIdx]?.visible) {
    targetIdx += delta
  }
  if (targetIdx < 0 || targetIdx >= list.length) return
  const [moved] = list.splice(curIdx, 1)
  if (moved) list.splice(targetIdx, 0, moved)
  passportLayout.value = list
  persistLayout()
}

function setPanelVisible(id: PassportPanelId, visible: boolean): void {
  passportLayout.value = passportLayout.value.map((p) => (p.id === id ? { ...p, visible } : p))
  persistLayout()
}

function setHeroElementVisible(id: PassportHeroElementId, visible: boolean): void {
  heroElements.value = { ...heroElements.value, [id]: visible }
  persistLayout()
}

function resetLayoutAndFinish(): void {
  passportLayout.value = DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
  heroElements.value = { ...DEFAULT_HERO_ELEMENTS }
  persistLayout()
  isEditingLayout.value = false
}

let historyCleanupTimer: ReturnType<typeof setInterval> | null = null

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

// ===== 设备信息与网格地址 =====
const deviceInfo = ref<PassportInfoResponse | null>(null)
const infoLoading = ref(false)
const resolvedGridAddress = ref('')
let gridResolveSeq = 0

// ===== Passport 信道列表与印章预览弹框 =====
const showRelayModal = ref(false)
const passportStations = ref<Array<PassportStationItem & { isPinned: boolean }>>([])
const relayListLoading = ref(false)
const relaySwitching = ref(false)
const stampPreviewCall = ref<string | null>(null)
const stampPreviewVisible = computed(() => Boolean(stampPreviewCall.value))

useModalBackHandler([showRelayModal, stampPreviewVisible])
const unregisterRelayModal = registerModal(
  () => showRelayModal.value,
  () => {
    showRelayModal.value = false
  },
  50
)
const unregisterStampPreviewModal = registerModal(
  () => Boolean(stampPreviewCall.value),
  () => {
    closeStampPreview()
  },
  40
)

const currentPassportStation = computed(() => {
  const relayName = deviceInfo.value?.relay?.trim()
  if (!relayName) return null
  const matched = passportStations.value.find((s) => s.name === relayName)
  return matched || { uid: -1, name: relayName }
})

async function resolveCurrentGrid(grid?: string): Promise<void> {
  const seq = ++gridResolveSeq
  const cleanGrid = (grid || '').trim()
  if (!cleanGrid) {
    resolvedGridAddress.value = ''
    return
  }
  const addr = await resolveGrid(cleanGrid)
  if (seq !== gridResolveSeq) return
  resolvedGridAddress.value = addr
}

async function loadPassportStations(): Promise<void> {
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client) return
  if (relayListLoading.value && stationsLoadingDeviceId === devId) return
  const seq = ++stationsReqSeq
  stationsLoadingDeviceId = devId
  relayListLoading.value = true
  try {
    const list = await client.stationControl.getAllStations()
    if (isUnmounted || seq !== stationsReqSeq || selectedDeviceId.value !== devId) return
    passportStations.value = list.map((s) => ({ ...s, isPinned: false }))
    const latest = client.getLatestInfo()
    if (latest) {
      deviceInfo.value = latest
      void resolveCurrentGrid(latest.grid)
      void settingsStore.syncPassportDeviceUserInfo(devId, latest)
    }
  } catch (err: any) {
    if (!isUnmounted && seq === stationsReqSeq && selectedDeviceId.value === devId) {
      toast.error(
        err?.message
          ? `${t('realtime.station.refreshListFailed')}: ${err.message}`
          : t('realtime.station.refreshListFailed')
      )
    }
  } finally {
    if (seq === stationsReqSeq) {
      relayListLoading.value = false
      stationsLoadingDeviceId = ''
    }
  }
}

function openRelayModal(): void {
  if (selectedDeviceId.value && selectedDeviceId.value === settingsStore.activeAddressId) {
    emit('open-channel-list')
    return
  }
  showRelayModal.value = true
  if (passportStations.value.length === 0) {
    void loadPassportStations()
  }
}

async function handleSelectRelay(uid: number | string): Promise<void> {
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client || relaySwitching.value) return
  const targetRelayName =
    passportStations.value.find((s) => String(s.uid) === String(uid))?.name || ''
  const seq = ++relaySwitchSeq
  relaySwitching.value = true
  try {
    const res = await client.stationControl.setCurrentStation(uid)
    if (isUnmounted || seq !== relaySwitchSeq || selectedDeviceId.value !== devId) return
    if (res?.ok) {
      showRelayModal.value = false
      if (res.async) {
        setTimeout(() => {
          if (isUnmounted || seq !== relaySwitchSeq || selectedDeviceId.value !== devId) return
          void refreshDeviceInfo(false).then(() => {
            if (
              isUnmounted ||
              seq !== relaySwitchSeq ||
              selectedDeviceId.value !== devId ||
              !targetRelayName ||
              deviceInfo.value?.relay === targetRelayName
            ) {
              return
            }
            setTimeout(() => {
              if (!isUnmounted && seq === relaySwitchSeq && selectedDeviceId.value === devId) {
                void refreshDeviceInfo(false)
              }
            }, 2000)
          })
        }, 2500)
      } else {
        await refreshDeviceInfo(false)
      }
    }
  } catch (err: any) {
    if (!isUnmounted && seq === relaySwitchSeq && selectedDeviceId.value === devId) {
      toast.error(err?.message || t('realtime.station.switchFailed'))
    }
  } finally {
    if (seq === relaySwitchSeq) {
      relaySwitching.value = false
    }
  }
}

// ===== Hero 发言状态与本地发言历史 =====
const speakingHistory = ref<PassportSpeakingRecord[]>([])
let speakerSilenceTimer: ReturnType<typeof setTimeout> | null = null
const SPEAKER_SILENCE_MS = 5000

const ownCallsign = computed(() => (deviceInfo.value?.call || '').trim().toUpperCase())
function isOwnCallsign(call: string): boolean {
  const own = ownCallsign.value
  const target = call.trim().toUpperCase()
  if (!own || !target) return false
  if (target === own) return true
  const ownBare = normalizePassportCallsign(own)
  const targetBare = normalizePassportCallsign(target)
  return Boolean(ownBare && targetBare && ownBare === targetBare)
}

function getStampHitCount(callsign?: string | null): number {
  const raw = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!raw) return 0
  const direct = stampHitCountMap.value.get(raw)
  if (direct !== undefined) return direct
  const bare = normalizePassportCallsign(raw)
  return bare ? stampHitCountMap.value.get(bare) || 0 : 0
}

const displaySpeaker = computed<PassportSpeakingRecord | null>(
  () => speakingHistory.value[0] || null
)

const displaySpeakerStampCount = computed(() => getStampHitCount(displaySpeaker.value?.call))

const isSpeakerActive = computed(() =>
  Boolean(displaySpeaker.value && displaySpeaker.value.endTime === null)
)

const speakerDurationText = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return '00:00'
  const end = sp.endTime ?? nowTick.value
  return formatDurationMmSs(Math.max(0, end - sp.startTime))
})

const myDeviceCoords = computed(() => gridToLatLng(deviceInfo.value?.grid))

function splitFirstChar(text?: string | null): [string, string] {
  const chars = Array.from(String(text || '').trim())
  return [chars[0] || '', chars.slice(1).join('')]
}

const displaySpeakerAddress = computed(() => getGridAddress(displaySpeaker.value?.grid))

const displaySpeakerDistance = computed(() => {
  const mine = myDeviceCoords.value
  if (!mine) return ''
  const target = gridToLatLng(displaySpeaker.value?.grid)
  if (!target) return ''
  return formatDistanceKm(haversineDistance(mine.lat, mine.lng, target.lat, target.lng))
})

const displaySpeakerBearing = computed<number | null>(() => {
  const mine = myDeviceCoords.value
  if (!mine) return null
  const target = gridToLatLng(displaySpeaker.value?.grid)
  if (!target) return null
  const bearing = calcBearing(mine.lat, mine.lng, target.lat, target.lng)
  return Number.isFinite(bearing) ? bearing : null
})

const displaySpeakerGeoText = computed(() => {
  if (displaySpeakerBearing.value === null || !displaySpeakerDistance.value) return ''
  const deg = displaySpeakerBearing.value
  return `${bearingToDirection(deg)} ${Math.round(deg)}° ${displaySpeakerDistance.value}`
})

const heroSpeaker = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return null
  return {
    callsign: sp.call,
    contactCount: displaySpeakerStampCount.value,
    serverName: sp.relay || deviceInfo.value?.relay || '',
    grid: sp.grid || '',
    address: displaySpeakerAddress.value || ''
  }
})

const speakingHistoryItems = computed(() =>
  speakingHistory.value.map((record) => {
    const active = record.endTime === null
    const statusText = active ? t('dashboard.labels.speaking') : formatTimeAgo(record.endTime)
    const duration = formatDurationMmSs(
      Math.max(0, (record.endTime ?? nowTick.value) - record.startTime)
    )
    return {
      key: record.call,
      callsign: record.call,
      countText: `x${getStampHitCount(record.call)}`,
      active,
      isSelf: isOwnCallsign(record.call),
      summaryText: `${statusText} ${duration}`,
      raw: record
    }
  })
)

watch(
  speakingHistory,
  (list) => {
    for (const item of list) {
      if (item.grid) {
        void ensureGrid(item.grid)
      }
    }
  },
  { immediate: true }
)

function loadSpeakingMetaMap(deviceId: string): Record<
  string,
  {
    freq?: string
    device?: string
    qth?: string
    grid?: string
    relay?: string
    stampId?: string
    blessing?: string
  }
> {
  try {
    const raw = localStorage.getItem(`${SPEAKING_META_LS_PREFIX}${deviceId}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveSpeakingMetaMap(deviceId: string, list: PassportSpeakingRecord[]): void {
  try {
    const map: Record<
      string,
      {
        freq?: string
        device?: string
        qth?: string
        grid?: string
        relay?: string
        stampId?: string
        blessing?: string
      }
    > = {}
    for (const r of list) {
      if (r.freq || r.device || r.qth || r.grid || r.relay || r.stampId || r.blessing) {
        map[r.call] = {
          freq: r.freq || undefined,
          device: r.device || undefined,
          qth: r.qth || undefined,
          grid: r.grid || undefined,
          relay: r.relay || undefined,
          stampId: r.stampId || undefined,
          blessing: r.blessing || undefined
        }
      }
    }
    localStorage.setItem(`${SPEAKING_META_LS_PREFIX}${deviceId}`, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

function persistSpeakingHistory(deviceId: string, nowMs = Date.now()): void {
  if (!deviceId) return
  const list = speakingHistory.value
  saveSpeakingMetaMap(deviceId, list)
  const payload = list
    .filter((r) => Boolean(r.call))
    .map((r) => ({
      sourceId: deviceId,
      callsign: r.call,
      serverName: r.relay || undefined,
      startedAt: Math.max(0, Math.floor(r.startTime || nowMs)),
      lastSeenAt: Math.max(0, Math.floor(r.endTime ?? r.startTime ?? nowMs))
    }))
  void getBridge()
    .appData.speakingHistory.save(deviceId, payload, nowMs)
    .catch(() => {})
}

function cleanupExpiredSpeakingHistory(): void {
  const cutoff = Date.now() - SPEAKING_HISTORY_TTL_MS
  const before = speakingHistory.value.length
  const filtered = speakingHistory.value.filter(
    (r) => r.endTime === null || (r.endTime || r.startTime) > cutoff
  )
  if (filtered.length !== before) {
    speakingHistory.value = filtered
    if (selectedDeviceId.value) {
      persistSpeakingHistory(selectedDeviceId.value)
    }
  }
}

async function hydrateSpeakingHistory(deviceId: string): Promise<void> {
  if (!deviceId) {
    hydrateSeq++
    speakingHistory.value = []
    return
  }
  const seq = ++hydrateSeq
  const cutoff = Date.now() - SPEAKING_HISTORY_TTL_MS
  const metaMap = loadSpeakingMetaMap(deviceId)
  const merged = new Map<string, PassportSpeakingRecord>()

  try {
    const items = await getBridge().appData.speakingHistory.load(deviceId)
    if (isUnmounted || seq !== hydrateSeq || selectedDeviceId.value !== deviceId) return
    for (const item of items) {
      const lastSeen = item.lastSeenAt || item.startedAt
      if (lastSeen <= cutoff) continue
      const call = item.callsign.trim().toUpperCase()
      if (!call) continue
      const meta = metaMap[call]
      merged.set(call, {
        call,
        relay: item.serverName || meta?.relay || '',
        freq: meta?.freq || '',
        device: meta?.device || '',
        qth: meta?.qth || '',
        grid: meta?.grid || '',
        stampId: meta?.stampId || '',
        blessing: meta?.blessing || '',
        startTime: item.startedAt,
        endTime: lastSeen
      })
    }
  } catch {
    /* ignore */
  }

  const liveRecords = speakingStore.allSpeakingHistories.filter((r) => r.addressId === deviceId)
  for (const r of liveRecords) {
    const lastSeen = r.endTime ?? r.startTime
    if (r.endTime !== null && lastSeen <= cutoff) continue
    const call = r.callsign.trim().toUpperCase()
    if (!call) continue
    const prev = merged.get(call)
    const meta = metaMap[call]
    merged.set(call, {
      call,
      relay: r.serverName || prev?.relay || meta?.relay || '',
      freq: prev?.freq || meta?.freq || '',
      device: prev?.device || meta?.device || '',
      qth: prev?.qth || meta?.qth || '',
      grid: r.grid || prev?.grid || meta?.grid || '',
      stampId: prev?.stampId || meta?.stampId || '',
      blessing: prev?.blessing || meta?.blessing || '',
      startTime: r.startTime,
      endTime: r.endTime
    })
  }

  for (const cur of speakingHistory.value) {
    const prev = merged.get(cur.call)
    merged.set(cur.call, {
      ...prev,
      ...cur,
      relay: cur.relay || prev?.relay || '',
      freq: cur.freq || prev?.freq || '',
      device: cur.device || prev?.device || '',
      qth: cur.qth || prev?.qth || '',
      grid: cur.grid || prev?.grid || '',
      stampId: cur.stampId || prev?.stampId || '',
      blessing: cur.blessing || prev?.blessing || ''
    })
  }

  speakingHistory.value = Array.from(merged.values()).sort((a, b) => b.startTime - a.startTime)
}

function clearHeroSpeakerTimer(): void {
  if (speakerSilenceTimer) {
    clearTimeout(speakerSilenceTimer)
    speakerSilenceTimer = null
  }
}

function onVoiceArrival(params: {
  call: string
  freq?: string
  device?: string
  qth?: string
  grid?: string
  wallMs: number
}): void {
  const call = params.call.trim().toUpperCase()
  if (!call) return
  const devId = selectedDeviceId.value
  const now = params.wallMs || Date.now()
  const list = [...speakingHistory.value]

  for (const item of list) {
    if (item.call !== call && item.endTime === null) {
      item.endTime = now
    }
  }

  const existingIdx = list.findIndex((item) => item.call === call)
  const existing = existingIdx >= 0 ? list.splice(existingIdx, 1)[0] : null
  const sameActive = Boolean(existing && existing.endTime === null)

  const freq = (params.freq || '').trim() || existing?.freq || ''
  const device = (params.device || '').trim() || existing?.device || ''
  const qth = (params.qth || '').trim() || existing?.qth || ''
  const grid = (params.grid || '').trim() || existing?.grid || ''
  const relay = (deviceInfo.value?.relay || '').trim() || existing?.relay || ''

  const updated: PassportSpeakingRecord = {
    call,
    relay,
    freq,
    device,
    qth,
    grid,
    stampId: existing?.stampId || getStampStyleEntry(call)?.id || '',
    blessing: existing?.blessing || '',
    startTime: sameActive && existing ? existing.startTime : now,
    endTime: null
  }
  list.unshift(updated)
  speakingHistory.value = list
  if (devId) persistSpeakingHistory(devId, now)

  if (speakerSilenceTimer) clearTimeout(speakerSilenceTimer)
  speakerSilenceTimer = setTimeout(() => {
    speakerSilenceTimer = null
    const endTs = Date.now()
    let changed = false
    speakingHistory.value = speakingHistory.value.map((item) => {
      if (item.call === call && item.endTime === null) {
        changed = true
        return { ...item, endTime: endTs }
      }
      return item
    })
    if (changed && devId && selectedDeviceId.value === devId) {
      persistSpeakingHistory(devId, endTs)
    }
  }, SPEAKER_SILENCE_MS)

  if (rollStarted.value) {
    applyRollRow({ call, freq, device, qth, grid, wallMs: now })
  }
}

function onStampArrival(params: {
  call: string
  stampId?: string
  blessing?: string
  source?: 'engine' | 'local'
  wallMs?: number
}): void {
  const call = normalizePassportCallsign(params.call)
  const devId = selectedDeviceId.value
  if (!call || !devId) return
  const stampId = (params.stampId || '').trim().toUpperCase()
  const blessing = (params.blessing || '').trim()

  if (stampId) {
    const eventMs = Number(params.wallMs)
    const stampMs = Number.isFinite(eventMs) && eventMs > 0 ? eventMs : Date.now()
    const recentKey = `${devId}:${call}`
    const prevMs = recentStampMsByCall.value[recentKey] || 0
    if (stampMs > prevMs) {
      recentStampMsByCall.value = {
        ...recentStampMsByCall.value,
        [recentKey]: stampMs
      }
    }
    passportStampsStore.recordStampStyle(devId, call, stampId)
    const imgKey = normalizeStampImgKey(call)
    if (imgKey && failedStampImgCalls.value.has(imgKey)) {
      const next = new Set(failedStampImgCalls.value)
      next.delete(imgKey)
      failedStampImgCalls.value = next
    }
  }

  if (stampId || blessing) {
    let changed = false
    speakingHistory.value = speakingHistory.value.map((item) => {
      if (normalizePassportCallsign(item.call) !== call) return item
      const nextStampId = stampId || item.stampId || ''
      const nextBlessing = blessing || item.blessing || ''
      if (nextStampId === (item.stampId || '') && nextBlessing === (item.blessing || '')) {
        return item
      }
      changed = true
      return {
        ...item,
        stampId: nextStampId,
        blessing: nextBlessing
      }
    })
    if (changed) {
      saveSpeakingMetaMap(devId, speakingHistory.value)
    }
  }

  if (params.source === 'local' || !isManagedByGlobalSpeaking()) {
    scheduleLocalStampsRefresh(devId)
  }
}

// ===== 章册状态 =====
const STAMPS_PAGE_SIZE = 100
const stamps = computed<PassportStampItem[]>(() =>
  passportStampsStore.getStamps(selectedDeviceId.value)
)
const stampHitCountMap = computed<Map<string, number>>(() =>
  passportStampsStore.getHitCountMap(selectedDeviceId.value)
)
const stampsLoading = computed<boolean>(() => passportStampsStore.isLoading(selectedDeviceId.value))
const stampsProgress = computed(() => passportStampsStore.getProgress(selectedDeviceId.value))
const stampSearch = ref('')
const stampSort = ref<StampSortKey>('last')
const visibleStampLimit = ref(STAMPS_PAGE_SIZE)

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

const displayedStamps = computed(() => filteredStamps.value.slice(0, visibleStampLimit.value))
const remainingStampsCount = computed(() =>
  Math.max(0, filteredStamps.value.length - displayedStamps.value.length)
)

const stampStyleMap = computed(() => passportStampsStore.getStampStyleMap(selectedDeviceId.value))

function getStampStyleEntry(callsign: string): PassportResolvedStampIcon | undefined {
  const rawKey = String(callsign || '')
    .trim()
    .toUpperCase()
  const normalized = normalizePassportCallsign(rawKey)
  return (
    (normalized ? stampStyleMap.value[normalized] : undefined) ||
    (rawKey ? stampStyleMap.value[rawKey] : undefined)
  )
}

function getSpeakingStampEntry(
  record: Pick<PassportSpeakingRecord, 'call' | 'stampId'> | null | undefined
): { id: string; img?: string } | null {
  if (!record?.call) return null
  const entry = getStampStyleEntry(record.call)
  if (entry?.id) {
    return entry
  }
  if (record.stampId) {
    return { id: record.stampId }
  }
  return null
}

const displaySpeakerStampEntry = computed(() => getSpeakingStampEntry(displaySpeaker.value))
const failedStampImgCalls = ref<Set<string>>(new Set())
const recentStampMsByCall = ref<Record<string, number>>({})

function normalizeContactTimestampMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value > 1e12 ? value : value * 1000
}

const stampLastContactMap = computed(() => {
  const map = new Map<string, number>()
  for (const item of stamps.value) {
    const call = normalizePassportCallsign(String(item.c || ''))
    const lastMs = normalizeContactTimestampMs(Number(item.l || item.f || 0))
    if (!call || !lastMs) continue
    const prev = map.get(call) || 0
    if (lastMs > prev) map.set(call, lastMs)
  }
  const devId = selectedDeviceId.value
  if (devId) {
    const prefix = `${devId}:`
    for (const [key, ms] of Object.entries(recentStampMsByCall.value)) {
      if (!key.startsWith(prefix)) continue
      const call = key.slice(prefix.length)
      const prev = map.get(call) || 0
      if (ms > prev) map.set(call, ms)
    }
  }
  return map
})

const displaySpeakerStampStale = computed(() => {
  const call = normalizePassportCallsign(String(displaySpeaker.value?.call || ''))
  if (!call) return true
  const lastMs = stampLastContactMap.value.get(call)
  if (!lastMs) return true
  const now = new Date(nowTick.value)
  const last = new Date(lastMs)
  return (
    last.getFullYear() !== now.getFullYear() ||
    last.getMonth() !== now.getMonth() ||
    last.getDate() !== now.getDate()
  )
})

function openStampPreviewByCall(callsign: string): void {
  const call = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!call) return
  const devId = selectedDeviceId.value
  const speakingMatch = speakingHistory.value.find(
    (item) => normalizePassportCallsign(item.call) === normalizePassportCallsign(call)
  )
  const existingStyle = getStampStyleEntry(call)
  if (devId && speakingMatch?.stampId && (!existingStyle || existingStyle.source !== 'device')) {
    passportStampsStore.recordStampStyle(devId, call, speakingMatch.stampId)
  }
  stampPreviewCall.value = call
}

function openHeroStampPreview(): void {
  const call = displaySpeaker.value?.call
  if (!call) return
  openStampPreviewByCall(call)
}

function closeStampPreview(): void {
  stampPreviewCall.value = null
}

function normalizeStampImgKey(callsign: string): string {
  const raw = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!raw) return ''
  return normalizePassportCallsign(raw) || raw
}

function markStampImageFailed(callsign: string): void {
  const key = normalizeStampImgKey(callsign)
  if (!key || failedStampImgCalls.value.has(key)) return
  const next = new Set(failedStampImgCalls.value)
  next.add(key)
  failedStampImgCalls.value = next
}

function getStampEntryImageUrl(
  callsign: string,
  entry: { id: string; img?: string } | null | undefined
): string | null {
  const key = normalizeStampImgKey(callsign)
  if (!key || failedStampImgCalls.value.has(key)) return null
  if (!entry?.id || isBuiltinPassportStampId(entry.id)) return null
  return passportStampsStore.getCachedStampImageUrl(entry.id)
}

function getStampCardImageUrl(callsign: string): string | null {
  const key = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!key) return null
  return getStampEntryImageUrl(key, getStampStyleEntry(key))
}

function getStampCardSvgShapes(callsign: string): PassportStampSvgShape[] {
  const entry = getStampStyleEntry(callsign)
  return getBuiltinPassportStampShapes(entry?.id)
}

function getStampCardStyleId(callsign: string): string | undefined {
  return getStampStyleEntry(callsign)?.id
}

function getStampLastContactMs(callsign?: string | null): number {
  const call = normalizePassportCallsign(String(callsign || ''))
  if (!call) return 0
  return stampLastContactMap.value.get(call) || 0
}

function getStampSvgCallText(callsign: string): string {
  return getPassportStampSvgTextLayout({ callsign }).call
}

const displaySpeakerStampSvg = computed<PassportStampSvgTextLayout>(() =>
  getPassportStampSvgTextLayout({
    callsign: displaySpeaker.value?.call,
    count: displaySpeakerStampCount.value,
    timestamp: getStampLastContactMs(displaySpeaker.value?.call),
    stampId: displaySpeakerStampEntry.value?.id
  })
)

const stampPreviewStampSvg = computed<PassportStampSvgTextLayout>(() =>
  getPassportStampSvgTextLayout({
    callsign: stampPreviewCall.value,
    count: getStampHitCount(stampPreviewCall.value),
    timestamp: getStampLastContactMs(stampPreviewCall.value),
    stampId: stampPreviewCall.value ? getStampCardStyleId(stampPreviewCall.value) : undefined
  })
)

const stampCardItems = computed(() =>
  displayedStamps.value.map((item) => ({
    callsign: item.c,
    count: item.t,
    firstDateText: formatStampDate(item.f),
    lastDateText: formatStampDate(item.l),
    lastTimeText: formatStampTime(item.l),
    imageUrl: getStampCardImageUrl(item.c),
    shapes: getStampCardSvgShapes(item.c),
    svgLayout: getPassportStampSvgTextLayout({
      callsign: item.c,
      count: item.t,
      timestamp: item.l || item.f,
      stampId: getStampCardStyleId(item.c)
    })
  }))
)

watch(
  [
    selectedDeviceId,
    displayedStamps,
    displaySpeaker,
    stampPreviewCall,
    stampsLoading,
    () => passportStampsStore.shouldUseCloudStyleFallback(selectedDeviceId.value)
  ],
  ([devId, list, speaker, previewCall, loading, useCloudFallback]) => {
    if (!devId || loading || !useCloudFallback) return
    const callsigns = list.map((item) => item.c)
    if (speaker?.call) {
      callsigns.push(speaker.call)
    }
    if (previewCall) {
      callsigns.push(previewCall)
    }
    if (callsigns.length > 0) {
      void passportStampsStore.ensureStampStylesForCallsigns(devId, callsigns)
    }
  },
  { immediate: true }
)

watch(
  [displaySpeakerStampEntry, displayedStamps, stampStyleMap, stampPreviewCall],
  ([heroEntry, list, _styleMap, previewCall]) => {
    const entries: Array<{ id: string; img?: string }> = []
    if (heroEntry?.id) {
      entries.push(heroEntry)
    }
    for (const item of list) {
      const entry = getStampStyleEntry(item.c)
      if (entry?.id) {
        entries.push(entry)
      }
    }
    if (previewCall) {
      const previewEntry = getStampStyleEntry(previewCall)
      if (previewEntry?.id) {
        entries.push(previewEntry)
      }
    }
    if (entries.length > 0) {
      void passportStampsStore.ensureStampImagesCached(entries)
    }
  },
  { immediate: true }
)

watch(selectedDeviceId, () => {
  failedStampImgCalls.value = new Set()
})

function loadMoreStamps(): void {
  visibleStampLimit.value += STAMPS_PAGE_SIZE
}

function showAllStamps(): void {
  visibleStampLimit.value = filteredStamps.value.length
}

watch([stampSearch, stampSort], () => {
  visibleStampLimit.value = STAMPS_PAGE_SIZE
})

const totalAllStampHits = computed(() => stamps.value.reduce((sum, item) => sum + item.t, 0))

// ===== 点名台状态 =====
const rollStarted = ref(false)
const rollZero = ref<number | null>(null)
const rollEndAt = ref<number | null>(null)
const rollRows = ref<PassportRollRow[]>([])

let unsubEngineSpeaking: (() => void) | null = null
let unsubEngineStamp: (() => void) | null = null
let unsubEngineStation: (() => void) | null = null
let infoRefreshTimer: ReturnType<typeof setInterval> | null = null
let localStampRefreshTimer: ReturnType<typeof setTimeout> | null = null
let localPollTimer: ReturnType<typeof setTimeout> | null = null

function clearLocalStampRefreshTimer(): void {
  if (localStampRefreshTimer) {
    clearTimeout(localStampRefreshTimer)
    localStampRefreshTimer = null
  }
}

function scheduleLocalStampsRefresh(devId: string): void {
  clearLocalStampRefreshTimer()
  localStampRefreshTimer = setTimeout(() => {
    localStampRefreshTimer = null
    if (!isUnmounted && selectedDeviceId.value === devId) {
      void passportStampsStore.loadStamps(devId, { force: true, silent: true })
    }
  }, 1500)
}

let localSince: number | null = null
let localLastNow: number | null = null
let localQsoSince: number | null = null
let localQsoLastNow: number | null = null
let localQsoSupported = true
let localOffsets: number[] = []
let localOffsetMs: number | null = null
let localEmptyPolls = 0

const formattedElapsed = computed(() => {
  if (!rollZero.value) return '--:--'
  const end = rollEndAt.value ?? nowTick.value
  const sec = Math.max(0, Math.floor((end - rollZero.value) / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`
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
    rollRows.value = Array.isArray(parsed?.rows)
      ? parsed.rows.map((r: Partial<PassportRollRow>) => ({
          call: String(r?.call || ''),
          first: Number(r?.first || 0),
          last: Number(r?.last || 0),
          n: Number(r?.n || 0),
          f: typeof r?.f === 'string' ? r.f : '',
          r: typeof r?.r === 'string' ? r.r : '',
          q: typeof r?.q === 'string' ? r.q : '',
          g: typeof r?.g === 'string' ? r.g : '',
          a: typeof r?.a === 'string' ? r.a : ''
        }))
      : []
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

let isUnmounted = false
let localPollGen = 0
let localPollInFlight = false
let infoReqSeq = 0
let stationsReqSeq = 0
let stationsLoadingDeviceId = ''
let relaySwitchSeq = 0
let hydrateSeq = 0

async function refreshDeviceInfo(showErrorToast = false): Promise<void> {
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client) {
    infoReqSeq++
    infoLoading.value = false
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    return
  }
  const seq = ++infoReqSeq
  infoLoading.value = true
  try {
    const info = await client.http.getInfo()
    if (isUnmounted || seq !== infoReqSeq || selectedDeviceId.value !== devId) return
    deviceInfo.value = info
    void resolveCurrentGrid(info.grid)
    void settingsStore.syncPassportDeviceUserInfo(devId, info)
  } catch (err: any) {
    if (showErrorToast && !isUnmounted && seq === infoReqSeq && selectedDeviceId.value === devId) {
      toast.error(err?.message || t('passport.info.disconnected'))
    }
  } finally {
    if (seq === infoReqSeq) {
      infoLoading.value = false
    }
  }
}

async function loadStamps(force = false): Promise<void> {
  const devId = selectedDeviceId.value
  if (!devId) return
  if (force) {
    failedStampImgCalls.value = new Set()
  }
  try {
    await passportStampsStore.loadStamps(devId, { force, silent: false })
  } catch (err: any) {
    if (!isUnmounted && selectedDeviceId.value === devId && (force || stamps.value.length === 0)) {
      toast.error(t('passport.stamps.loadFailed', { reason: err?.message || String(err) }))
    }
  }
}

function applyRollRow(params: {
  call: string
  freq: string
  device: string
  qth: string
  grid?: string
  wallMs: number
}): void {
  const grid = (params.grid || '').trim().toUpperCase()
  const existing = rollRows.value.find((item) => item.call === params.call)
  if (!existing) {
    const row: PassportRollRow = {
      call: params.call,
      first: Math.round(params.wallMs),
      last: Math.round(params.wallMs),
      n: 1,
      f: params.freq,
      r: params.device,
      q: params.qth,
      g: grid,
      a: '',
      hot: true
    }
    rollRows.value.push(row)
    setTimeout(() => {
      row.hot = false
    }, 2000)
  } else {
    existing.last = Math.round(params.wallMs)
    existing.n += 1
    if (!existing.f && params.freq) existing.f = params.freq
    if (!existing.r && params.device) existing.r = params.device
    if (!existing.q && params.qth) existing.q = params.qth
    if (!existing.g && grid) existing.g = grid
  }
  saveRollState()
}

const managedByGlobalSpeaking = computed(() =>
  Boolean(selectedDeviceId.value && speakingStore.isAddressManaged(selectedDeviceId.value))
)

function isManagedByGlobalSpeaking(): boolean {
  return managedByGlobalSpeaking.value
}

watch(managedByGlobalSpeaking, (managed) => {
  if (!selectedDeviceId.value) return
  if (managed) {
    stopLocalPolling()
  } else if (!localPollTimer && !localPollInFlight) {
    localEmptyPolls = 0
    void pollLocalStep()
  }
})

function stopLocalPolling(): void {
  localPollGen += 1
  if (localPollTimer) {
    clearTimeout(localPollTimer)
    localPollTimer = null
  }
}

function noteLocalOffset(devNow: number, t0: number, t1: number): void {
  const off = Date.now() - (t1 - t0) / 2 - devNow
  localOffsets.push(off)
  if (localOffsets.length > 8) localOffsets.shift()
  const sorted = [...localOffsets].sort((a, b) => a - b)
  localOffsetMs = sorted[Math.floor(sorted.length / 2)] ?? off
}

function scheduleNextLocalPoll(delayMs?: number): void {
  stopLocalPolling()
  if (isUnmounted || !selectedDeviceId.value || isManagedByGlobalSpeaking()) return
  const gen = localPollGen
  const hidden = typeof document !== 'undefined' && document.hidden
  const baseMs =
    delayMs ?? (localEmptyPolls <= 5 ? 1000 : Math.min(5000, 1000 * (localEmptyPolls - 4)))
  const nextMs = hidden ? Math.max(baseMs, 8000) : baseMs
  localPollTimer = setTimeout(() => {
    localPollTimer = null
    if (isUnmounted || gen !== localPollGen) return
    void pollLocalStep()
  }, nextMs)
}

async function pollLocalQsoStep(
  client: PassportSourceClient,
  devId: string,
  gen: number
): Promise<boolean> {
  if (!localQsoSupported || isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId)
    return false
  try {
    const querySince = localQsoSince ?? 0
    const res = await client.http.getQso(querySince)
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return false

    if (Number.isFinite(res.now)) {
      if (
        (localQsoSince !== null && res.seq < localQsoSince) ||
        (localQsoLastNow !== null && res.now < localQsoLastNow - 500)
      ) {
        localQsoLastNow = res.now
        localQsoSince = res.seq
      } else {
        localQsoLastNow = res.now
      }
    }

    let gotNewQso = false
    for (const evt of res.evt as PassportQsoEvent[]) {
      if (localQsoSince !== null && evt.s <= localQsoSince) continue
      const wallMs =
        localOffsetMs !== null && Number.isFinite(evt.t) ? localOffsetMs + evt.t : Date.now()
      onStampArrival({
        call: String(evt.c || ''),
        stampId: typeof evt.st === 'string' ? evt.st : '',
        blessing: typeof evt.b === 'string' ? evt.b : '',
        source: 'local',
        wallMs
      })
      gotNewQso = true
      if (localQsoSince === null || evt.s > localQsoSince) {
        localQsoSince = evt.s
      }
    }
    if (localQsoSince === null || res.seq > localQsoSince) {
      localQsoSince = res.seq
    }
    return gotNewQso
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes('HTTP 404')) {
      localQsoSupported = false
    }
    return false
  }
}

async function pollLocalStep(): Promise<void> {
  const devId = selectedDeviceId.value
  if (isUnmounted || !devId || isManagedByGlobalSpeaking() || localPollInFlight) return
  const client = getSelectedClient()
  if (!client) return
  const gen = localPollGen
  localPollInFlight = true
  try {
    if (localSince === null) {
      const t0 = Date.now()
      const base = await client.http.baselineRoll()
      if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
      const t1 = Date.now()
      localSince = base.seq
      localLastNow = base.now
      noteLocalOffset(base.now, t0, t1)
      try {
        const qsoBase = await client.http.baselineQso()
        if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
        localQsoSince = qsoBase.seq
        localQsoLastNow = Number.isFinite(qsoBase.now) ? qsoBase.now : null
      } catch (err) {
        if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
        const msg = err instanceof Error ? err.message : String(err)
        if (msg.includes('HTTP 404')) {
          localQsoSupported = false
        }
      }
      scheduleNextLocalPoll(1000)
      return
    }
    const t0 = Date.now()
    const res = await client.http.getRoll(localSince)
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
    const t1 = Date.now()

    if (Number.isFinite(res.now)) {
      if (res.seq < localSince || (localLastNow !== null && res.now < localLastNow - 500)) {
        localOffsets = []
        localOffsetMs = null
        localLastNow = res.now
        localSince = res.seq
      } else {
        localLastNow = res.now
      }
      noteLocalOffset(res.now, t0, t1)
    }

    let gotNew = false
    for (const evt of res.evt as PassportRollEvent[]) {
      if (evt.s <= localSince) continue
      const wallMs =
        localOffsetMs !== null && Number.isFinite(evt.t) ? localOffsetMs + evt.t : Date.now()
      onVoiceArrival({
        call: String(evt.c || ''),
        freq: typeof evt.f === 'string' ? evt.f : '',
        device: typeof evt.r === 'string' ? evt.r : '',
        qth: typeof evt.a === 'string' ? evt.a : '',
        grid: typeof evt.g === 'string' ? evt.g : '',
        wallMs
      })
      gotNew = true
      if (evt.s > localSince) localSince = evt.s
    }
    if (res.seq > localSince) localSince = res.seq
    const gotNewQso = localQsoSupported ? await pollLocalQsoStep(client, devId, gen) : false
    localEmptyPolls = gotNew || gotNewQso ? 0 : localEmptyPolls + 1
    scheduleNextLocalPoll()
  } catch {
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
    localEmptyPolls = Math.min(localEmptyPolls + 1, 10)
    scheduleNextLocalPoll(5000)
  } finally {
    localPollInFlight = false
  }
}

function formatStampDate(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '--'
  const full = formatTimestampMinute(unixSec)
  return full ? full.split(' ')[0] || '--' : '--'
}

function formatStampTime(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return ''
  const full = formatTimestampMinute(unixSec)
  return full ? full.split(' ')[1] || '' : ''
}

function formatUnixTime(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '--'
  return formatDateTime(unixSecondsToDate(unixSec))
}

async function saveCsvFile(filename: string, content: string): Promise<void> {
  try {
    const res = (await getBridge().engine.hooks.saveFile(
      filename,
      `\ufeff${content}`,
      'text/csv;charset=utf-8'
    )) as { displayPath?: string } | undefined
    if (res?.displayPath) {
      toast.success(t('common.app.savedToPath', { path: res.displayPath }))
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    toast.error(t('common.app.exportFailed', { reason }))
  }
}

async function exportStampsCsv(): Promise<void> {
  if (filteredStamps.value.length === 0) {
    toast.warning(t('passport.stamps.exportEmpty'))
    return
  }
  const headers = [
    t('passport.stamps.colIndex'),
    t('passport.stamps.colCallsign'),
    t('passport.stamps.colCount'),
    t('passport.stamps.colFirst'),
    t('passport.stamps.colLast')
  ]
  const rows = filteredStamps.value.map((item, idx) => [
    idx + 1,
    item.c,
    item.t,
    formatUnixTime(item.f),
    formatUnixTime(item.l)
  ])
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`passport-stamps_${stamp}.csv`, buildCsvContent(headers, rows))
}

async function exportRollCsv(): Promise<void> {
  if (rollRows.value.length === 0) {
    toast.warning(t('passport.roll.exportEmpty'))
    return
  }
  const headers = [
    t('passport.roll.colIndex'),
    t('passport.roll.colCallsign'),
    t('passport.roll.colFirst'),
    t('passport.roll.colCount'),
    t('passport.roll.colFreq'),
    t('passport.roll.colDevice'),
    t('passport.roll.colQth'),
    t('passport.roll.colGrid'),
    t('passport.roll.colAntenna')
  ]
  const rows = rollRows.value.map((r, idx) => [
    idx + 1,
    r.call,
    r.first > 0 ? formatDateTime(new Date(r.first)) : '',
    r.n,
    r.f,
    r.r,
    r.q,
    r.g,
    r.a
  ])
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`passport-roll_${stamp}.csv`, buildCsvContent(headers, rows))
}

async function toggleRoll(): Promise<void> {
  if (rollStarted.value) {
    rollStarted.value = false
    rollEndAt.value = Date.now()
    saveRollState()
    toast.success(t('passport.roll.stoppedToast'))
    return
  }

  const devId = selectedDeviceId.value
  if (rollRows.value.length > 0) {
    const confirmed = await confirmDialog.show(
      t('passport.roll.confirmNewRound', { count: rollRows.value.length })
    )
    if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  }

  rollRows.value = []
  rollZero.value = Date.now()
  rollEndAt.value = null
  localEmptyPolls = 0
  rollStarted.value = true
  saveRollState()
  toast.success(t('passport.roll.startedToast'))
  if (!isManagedByGlobalSpeaking() && !localPollTimer && !localPollInFlight) {
    void pollLocalStep()
  }
}

async function clearRollRows(): Promise<void> {
  const devId = selectedDeviceId.value
  const confirmed = await confirmDialog.show(t('passport.roll.confirmClear'))
  if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  rollRows.value = []
  rollZero.value = null
  rollEndAt.value = null
  saveRollState()
}

async function removeRollRow(idx: number): Promise<void> {
  const row = rollRows.value[idx]
  if (!row) return
  const devId = selectedDeviceId.value
  const targetCall = row.call
  const confirmed = await confirmDialog.show(
    t('passport.roll.confirmRemoveRow', { callsign: targetCall })
  )
  if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  const targetIdx = rollRows.value.findIndex((item) => item.call === targetCall)
  if (targetIdx === -1) return
  rollRows.value.splice(targetIdx, 1)
  saveRollState()
}

function addManualRollCall(call: string): void {
  if (!call) return
  applyRollRow({ call, freq: '', device: '', qth: '', grid: '', wallMs: Date.now() })
}

function updateRollCell(idx: number, field: RollEditableField, value: string): void {
  const row = rollRows.value[idx]
  if (!row) return
  row[field] = value
  saveRollState()
}

function goSettings(): void {
  void router.push('/settings')
}

watch(
  () => settingsStore.activeAddressId,
  (activeId) => {
    const activePassport = passportDevices.value.find((d) => d.id === activeId)
    if (activePassport) {
      selectedDeviceId.value = activePassport.id
    }
  },
  { immediate: true }
)

watch(
  passportDevices,
  (list) => {
    if (list.length === 0) {
      selectedDeviceId.value = ''
      return
    }
    if (!list.some((d) => d.id === selectedDeviceId.value)) {
      const active = list.find((d) => d.id === settingsStore.activeAddressId)
      selectedDeviceId.value = active?.id || list[0]?.id || ''
    }
  },
  { immediate: true }
)

watch(
  selectedDeviceId,
  (id) => {
    infoReqSeq++
    stationsReqSeq++
    stationsLoadingDeviceId = ''
    relaySwitchSeq++
    hydrateSeq++
    infoLoading.value = false
    relayListLoading.value = false
    relaySwitching.value = false
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    passportStations.value = []
    showRelayModal.value = false
    stampPreviewCall.value = null
    stopLocalPolling()
    clearLocalStampRefreshTimer()
    clearHeroSpeakerTimer()
    speakingHistory.value = []
    visibleStampLimit.value = STAMPS_PAGE_SIZE
    localSince = null
    localLastNow = null
    localQsoSince = null
    localQsoLastNow = null
    localQsoSupported = true
    localOffsets = []
    localOffsetMs = null
    localEmptyPolls = 0
    if (!id) {
      return
    }
    passportStampsStore.hydrateFromCache(id)
    loadRollState(id)
    void hydrateSpeakingHistory(id)
    const cachedInfo = getSelectedClient()?.getLatestInfo()
    if (cachedInfo) {
      deviceInfo.value = cachedInfo
      void resolveCurrentGrid(cachedInfo.grid)
      void settingsStore.syncPassportDeviceUserInfo(id, cachedInfo)
    }
    if (!cachedInfo || !isManagedByGlobalSpeaking()) {
      void refreshDeviceInfo(false)
    }
    void loadStamps(false)
    if (!isManagedByGlobalSpeaking() && !localPollInFlight) {
      void pollLocalStep()
    }
  },
  { immediate: true }
)

onMounted(() => {
  historyCleanupTimer = setInterval(() => {
    cleanupExpiredSpeakingHistory()
  }, 60 * 1000)
  infoRefreshTimer = setInterval(
    () => {
      if (
        selectedDeviceId.value &&
        !infoLoading.value &&
        (typeof document === 'undefined' || document.visibilityState === 'visible')
      ) {
        if (isManagedByGlobalSpeaking()) {
          const latest = getSelectedClient()?.getLatestInfo()
          if (latest) {
            deviceInfo.value = latest
            void resolveCurrentGrid(latest.grid)
            void settingsStore.syncPassportDeviceUserInfo(selectedDeviceId.value, latest)
          }
        } else {
          void refreshDeviceInfo(false)
        }
      }
    },
    5 * 60 * 1000
  )
  unsubEngineSpeaking = getBridge().engine.events.on('realtime:speaking', (ev) => {
    if (!ev.isSpeaking || ev.sourceId !== selectedDeviceId.value) return
    const raw = ev.raw as {
      event?: { f?: string; r?: string; a?: string; g?: string }
      profile?: { freqMhz?: string; device?: string; qth?: string; grid?: string }
    }
    onVoiceArrival({
      call: ev.callsign,
      freq: raw?.event?.f || raw?.profile?.freqMhz || '',
      device: raw?.event?.r || raw?.profile?.device || '',
      qth: raw?.event?.a || raw?.profile?.qth || '',
      grid: raw?.event?.g || raw?.profile?.grid || ev.grid || '',
      wallMs: ev.timestamp || Date.now()
    })
  })
  unsubEngineStamp = getBridge().engine.events.on('realtime:stamp', (ev) => {
    if (ev.sourceId !== selectedDeviceId.value || !ev.callsign) return
    onStampArrival({
      call: ev.callsign,
      stampId: ev.stampId,
      blessing: ev.blessing,
      source: 'engine',
      wallMs: ev.timestamp
    })
  })
  unsubEngineStation = getBridge().engine.events.on('realtime:station', (ev) => {
    if (ev.sourceId !== selectedDeviceId.value || !ev.name) return
    if (!deviceInfo.value) {
      void refreshDeviceInfo(false)
      return
    }
    if (deviceInfo.value.relay !== ev.name) {
      deviceInfo.value = { ...deviceInfo.value, relay: ev.name }
      void refreshDeviceInfo(false)
    }
  })
})

onUnmounted(() => {
  isUnmounted = true
  unregisterRelayModal()
  unregisterStampPreviewModal()
  stopLocalPolling()
  clearLocalStampRefreshTimer()
  clearHeroSpeakerTimer()
  if (historyCleanupTimer) {
    clearInterval(historyCleanupTimer)
    historyCleanupTimer = null
  }
  if (infoRefreshTimer) {
    clearInterval(infoRefreshTimer)
    infoRefreshTimer = null
  }
  if (unsubEngineSpeaking) {
    unsubEngineSpeaking()
    unsubEngineSpeaking = null
  }
  if (unsubEngineStamp) {
    unsubEngineStamp()
    unsubEngineStamp = null
  }
  if (unsubEngineStation) {
    unsubEngineStation()
    unsubEngineStation = null
  }
})
</script>

<style scoped>
.hero-device-select {
  margin-right: auto;
  padding: 0.18rem 0.48rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.78rem;
  pointer-events: auto;
}

.hero-device-select:focus {
  outline: none;
}

.speaker-stamp-badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: clamp(2.35rem, 5.4vw, 3.85rem);
  height: clamp(2.35rem, 5.4vw, 3.85rem);
  padding: 0;
  border: 0;
  background: transparent;
  flex-shrink: 0;
  cursor: pointer;
  user-select: none;
  transition:
    opacity 0.2s ease,
    transform 0.16s ease;
}

.speaker-stamp-badge.idle {
  opacity: 0.78;
}

.speaker-stamp-badge.stale {
  filter: grayscale(1);
  opacity: 0.42;
}

@media (hover: hover) and (pointer: fine) {
  .speaker-stamp-badge:hover {
    background: transparent;
    transform: scale(1.06);
  }

  .speaker-stamp-badge.stale:hover {
    opacity: 0.58;
  }
}

.speaker-freq {
  white-space: nowrap;
}

.speaker-qth {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
}

.inline-meta-icon {
  width: 0.88em;
  height: 0.88em;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.78;
}

.history-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.18rem;
  width: 100%;
  min-height: calc(0.78rem * 1.3 * 4 + 0.45rem);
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
  font-weight: 500;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-tags-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.35rem;
  width: 100%;
  min-width: 0;
}

.history-loc,
.history-qth {
  display: -webkit-box;
  width: 100%;
  max-width: 100%;
  color: var(--text-tertiary);
  font-size: 0.76rem;
  font-weight: 400;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.history-meta-icon {
  display: inline-block;
  width: 0.74rem;
  height: 0.74rem;
  margin-right: 0.22rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.72;
  vertical-align: -0.1em;
}

.history-grid-tag {
  display: inline-block;
  padding: 0 0.28rem;
  border-radius: 3px;
  background: var(--alpha-neutral-12);
  color: var(--text-secondary);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.4;
  white-space: nowrap;
}

.history-freq-tag {
  color: var(--text-secondary);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.72rem;
  line-height: 1.4;
  white-space: nowrap;
}

.history-icon-pair {
  white-space: nowrap;
}

.history-qth-part.has-next {
  margin-right: 0.42rem;
}
</style>
