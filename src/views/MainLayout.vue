<template>
  <div class="container" :class="{ 'dashboard-fullscreen': isDashboardFullscreen }">
    <!-- 标题栏（含桌面端导航） -->
    <AppHeader
      v-show="!isDashboardFullscreen"
      :today-logs="todayLogs"
      :total-logs="totalLogs"
      :unique-callsigns="uniqueCallsigns"
      :db-loaded="dbLoaded"
      :has-unread-messages="hasUnreadMessages"
      :current-station-name="speakingStatus.primaryServerInfo.value?.name"
      @open-nav-menu="showQuickNav = true"
      @open-channel-list="handleOpenStationList"
    />

    <!-- 发言状态条 -->
    <SpeakingBar
      v-show="!isDashboardFullscreen"
      :current-speaker="speakingStatus.currentSpeaker.value"
      :current-speaker-address="speakingStatus.currentSpeakerAddress.value"
      :speaking-history="speakingStatus.speakingHistory.value"
      :fmo-address="settings.fmoAddress.value"
      :events-connected="speakingStatus.eventsConnected.value"
      :selected-from-callsign="selectedFromCallsign"
      :all-speaking-histories="speakingStatus.allSpeakingHistories.value"
      :all-current-speakers="speakingStatus.allCurrentSpeakers.value"
      :address-list="settings.addressList.value"
      :multi-select-mode="settings.multiSelectMode.value"
      :active-address-id="settings.activeAddressId.value || ''"
      :is-audio-playing="isAudioPlaying"
      :is-audio-muted="isAudioMuted"
      :today-contacted-callsigns="settings.todayContactedCallsigns.value"
      :contact-counts="settings.contactCounts.value"
      :passport-contact-counts="passportContactCounts"
      @click="showSpeakingHistory = true"
      @toggle-audio="handleToggleAudio"
    />

    <!-- 下拉刷新指示器（触摸设备，在 content-area 上方） -->
    <div
      v-if="supportsPullToRefresh && !isDashboardFullscreen"
      class="pull-refresh-indicator"
      :style="{ height: pullDistance + 'px', opacity: Math.min(pullDistance / PULL_THRESHOLD, 1) }"
    >
      <span class="refresh-icon" :class="{ spinning: isRefreshing }">↻</span>
      <span class="refresh-text">{{
        isRefreshing
          ? t('common.pullRefresh.refreshing')
          : pullDistance >= PULL_THRESHOLD
            ? t('common.pullRefresh.release')
            : t('common.pullRefresh.pull')
      }}</span>
    </div>

    <!-- 路由视图 -->
    <div
      ref="contentAreaRef"
      class="content-area"
      :class="{ 'pull-snapping': !isPullTracking && !isRefreshing }"
      :style="supportsPullToRefresh ? { transform: `translateY(${pullDistance}px)` } : {}"
      @scroll.capture.passive="handleScroll"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
    >
      <router-view v-slot="{ Component }">
        <component
          :is="Component"
          :db-loaded="dbLoaded"
          :selected-from-callsign="selectedFromCallsign"
          :loading="loading || dataQuery.loading.value"
          :error="error || dataQuery.error.value"
          :import-progress="importProgress"
          :fmo-sync-message="fmoSync.autoSyncMessage.value"
          :data-query="dataQuery"
          :callsign-records="callsignRecords"
          :active-address-id="settings.activeAddressId.value"
          :address-list="settings.addressList.value"
          :fmo-address="settings.fmoAddress.value"
          :protocol="settings.protocol.value"
          :syncing="fmoSync.syncing.value"
          :sync-status="fmoSync.syncStatus.value"
          :multi-select-mode="settings.multiSelectMode.value"
          :selected-address-ids="settings.selectedAddressIds.value"
          :multi-sync-progress="fmoSync.multiSyncProgress.value"
          :audio-volume="settings.audioVolume.value"
          :backup-busy="backupBusy"
          :backup-progress="backupProgress"
          :backup-status-text="backupStatusText"
          :backup-error="backupError"
          :repairing-data="repairingData"
          :contact-counts="settings.contactCounts.value"
          :today-logs="todayLogs"
          :total-logs="totalLogs"
          :unique-callsigns="uniqueCallsigns"
          @execute-query="executeQuery"
          @show-callsign-records="handleShowCallsignRecords"
          @open-channel-list="handleOpenStationList"
          @toggle-dashboard-fullscreen="toggleDashboardFullscreen"
          @select-files="triggerFileInput"
          @export-data="handleExportData"
          @export-fmo-zip="handleExportFmoZip"
          @export-adif="handleExportAdif"
          @sync-days="handleSyncDays"
          @sync-incremental="handleSyncIncremental"
          @sync-full="handleSyncFull"
          @backup-logs="handleBackupLogs"
          @repair-data="handleRepairData"
          @clear-all-data="handleClearAllData"
          @update:multi-select-mode="handleSetMultiSelectMode"
          @toggle-address-selection="handleToggleAddressSelection"
          @sync-multiple="handleSyncMultiple"
          @add-address="handleAddAddress"
          @update-address="handleUpdateAddress"
          @delete-address="handleDeleteAddress"
          @select-address="handleSelectAddress"
          @clear-all-addresses="handleClearAllAddresses"
          @refresh-user-info="handleRefreshUserInfo"
          @validate-and-select="handleValidateAndSelect"
          @update-audio-volume="handleUpdateAudioVolume"
        />
      </router-view>
    </div>

    <!-- 放在滚动容器外，避免受 content-area transform 影响 -->
    <transition name="fade">
      <button v-show="showBackToTop" class="back-to-top-btn" @click="scrollToTop">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </button>
    </transition>

    <!-- 通联记录弹框 -->
    <CallsignRecordsModal
      v-if="callsignRecords.showCallsignModal.value"
      :visible="callsignRecords.showCallsignModal.value"
      :callsign="callsignRecords.currentCallsign.value"
      :records="callsignRecords.callsignRecords.value"
      :highlight-timestamp="callsignRecords.highlightTimestamp.value"
      @close="callsignRecords.closeCallsignModal()"
    />

    <!-- 隐藏的文件输入 -->
    <input
      id="db-file-input"
      ref="fileInputRef"
      type="file"
      :accept="fileInputAccept"
      multiple
      class="hidden-input"
      @change="handleFileSelect"
    />

    <!-- 发言历史弹框 -->
    <SpeakingHistoryModal
      v-if="showSpeakingHistory"
      :visible="showSpeakingHistory"
      :history="speakingStatus.speakingHistory.value"
      :today-contacted-callsigns="settings.todayContactedCallsigns.value"
      :station-connected="speakingStatus.primaryConnected.value"
      :current-station="speakingStatus.primaryServerInfo.value"
      :station-busy="stationBusy"
      :selected-from-callsign="selectedFromCallsign"
      :all-speaking-histories="speakingStatus.allSpeakingHistories.value"
      :all-current-speakers="speakingStatus.allCurrentSpeakers.value"
      :address-list="settings.addressList.value"
      :multi-select-mode="settings.multiSelectMode.value"
      :active-address-id="settings.activeAddressId.value || ''"
      :contact-counts="settings.contactCounts.value"
      :passport-contact-counts="passportContactCounts"
      @close="showSpeakingHistory = false"
      @show-callsign-records="handleShowCallsignRecords"
      @station-prev="handleStationPrev"
      @station-next="handleStationNext"
      @station-refresh="handleStationRefresh"
      @station-open-list="handleOpenStationList"
    />

    <!-- 服务器列表弹框 -->
    <StationListModal
      v-if="showStationList"
      :visible="showStationList"
      :station-list="stationList"
      :current-station="speakingStatus.primaryServerInfo.value"
      :loading="stationListLoading"
      :show-primary-badge="settings.multiSelectMode.value"
      :importing="stationImport.visible"
      :allow-import="settings.activeSourceType.value !== 'passport'"
      :show-pinned-summary="settings.activeSourceType.value !== 'passport'"
      @close="handleCloseStationList"
      @select="handleStationSelect"
      @refresh="handleRefreshStationList"
      @import-station="handleImportStation"
    />
    <div v-if="stationImport.visible" class="station-import-overlay">
      <section class="station-import-status" role="status" aria-live="polite">
        <div v-if="stationImportCloseSeconds !== null" class="station-import-close-control">
          <span>{{
            t('realtime.station.importCloseAfter', { seconds: stationImportCloseSeconds })
          }}</span>
          <button type="button" @click="closeStationImport">{{ t('common.actions.close') }}</button>
        </div>
        <div v-if="!stationImport.failed" class="station-import-spinner" aria-hidden="true"></div>
        <div v-else class="station-import-failed-icon" aria-hidden="true">!</div>
        <h3>
          {{
            stationImport.failed ? t('realtime.station.importFailedTitle') : stationImport.status
          }}
        </h3>
        <p v-if="stationImport.failed" class="station-import-error">{{ stationImport.error }}</p>
      </section>
    </div>

    <!-- 快捷导航弹框 -->
    <QuickNavModal
      v-if="showQuickNav"
      :visible="showQuickNav"
      :db-loaded="dbLoaded"
      @close="showQuickNav = false"
    />

    <!-- 底部导航栏（手机端显示，仅图标保持简洁） -->
    <nav v-show="!isDashboardFullscreen" class="query-nav mobile-nav">
      <router-link
        v-for="item in primaryNavRoutes"
        :key="item.path"
        :to="item.path"
        class="nav-tab"
        :title="t(item.titleKey)"
        :aria-label="t(item.titleKey)"
      >
        <SvgIcon :name="item.icon" :size="24" class="nav-icon" />
        <span
          v-if="item.type === 'messages' && hasUnreadMessages"
          class="mobile-unread-badge"
        ></span>
      </router-link>
    </nav>
  </div>
</template>

<script setup>
import {
  ref,
  shallowRef,
  computed,
  defineAsyncComponent,
  onMounted,
  onUnmounted,
  watch,
  provide
} from 'vue'
import { useRoute, useRouter } from 'vue-router'

// 组件
import AppHeader from '../components/home/AppHeader.vue'
import SpeakingBar from '../components/home/SpeakingBar.vue'
import SvgIcon from '../components/common/SvgIcon.vue'

const CallsignRecordsModal = defineAsyncComponent(
  () => import('../components/home/modals/CallsignRecordsModal.vue')
)
const SpeakingHistoryModal = defineAsyncComponent(
  () => import('../components/home/modals/SpeakingHistoryModal.vue')
)
const StationListModal = defineAsyncComponent(
  () => import('../components/home/modals/StationListModal.vue')
)
const QuickNavModal = defineAsyncComponent(
  () => import('../components/home/modals/QuickNavModal.vue')
)

// Composables
import { storeToRefs } from 'pinia'
import { useSpeakingStatusStore } from '../stores/speakingStore'
import { useSyncStore } from '../stores/syncStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useAudioPlayerStore } from '../stores/audioPlayerStore'
import { useDataQuery, useCallsignRecords } from '../composables/useDataQuery'
import { useDbManager } from '../composables/useDbManager'
import {
  useModalBackHandler,
  registerModal,
  countOpenModals,
  closeTopModal
} from '../composables/useModalBackHandler'
import toast from '../composables/useToast'
import confirmDialog from '../composables/useConfirm'
import {
  exportQsoToDb,
  exportQsoToFmoZip,
  exportQsoToAdif,
  getBridge,
  getDefaultHomePath,
  getFmoStationControl
} from '@/bridge'
import { normalizeHost } from '../utils/urlUtils'
import { t } from '@/i18n'
import { useNavigation } from '@/bridge'
import { useMessageStore } from '../stores/messageStore'
import {
  addHardwareBackListener,
  exitNativeApp,
  isAndroidNativeRuntimeAvailable
} from '../platform/runtime'

// 路由
const { primaryNavRoutes } = useNavigation()
const route = useRoute()
const router = useRouter()

// UI 状态
const showSpeakingHistory = ref(false)
const fileInputRef = ref(null)
const fileInputAccept = isAndroidNativeRuntimeAvailable() ? '*/*' : '.db,.zip,.adi,.adif'
const contentAreaRef = ref(null)
const showBackToTop = ref(false)
let activeScrollElement = null
const isDashboardFullscreen = ref(false)
let scrollTimer = null

function toggleDashboardFullscreen() {
  isDashboardFullscreen.value = !isDashboardFullscreen.value
}

// 快捷导航弹框状态
const showQuickNav = ref(false)

// 服务器列表弹框状态
const showStationList = ref(false)

// 下拉刷新状态（触摸设备，包括原生 App 和手机浏览器）
const supportsPullToRefresh = 'ontouchstart' in window
const isRefreshing = ref(false)
const pullDistance = ref(0)
const PULL_THRESHOLD = 80
let pullTouchStartX = 0
let pullTouchStartY = 0
let pullTouchCurrentY = 0
let pullTargetEl = null
let isPullTracking = false

// 判断触摸目标是否为 range 滑块（避免与下拉刷新冲突）
function isRangeSliderTarget(target) {
  if (!target) return false
  // 检查当前节点及其祖先节点（最多向上查找5层，避免性能问题）
  let el = target
  let depth = 0
  while (el && depth < 5) {
    if (el.tagName === 'INPUT' && el.type === 'range') return true
    el = el.parentElement
    depth++
  }
  return false
}

// 检查触摸点到内容区之间的所有可滚动容器是否均处于顶部
function isAtScrollTop(target) {
  const container = contentAreaRef.value
  if (container && container.scrollTop > 0) return false
  if (typeof document !== 'undefined') {
    const docScrollTop = document.scrollingElement?.scrollTop || window.scrollY || 0
    if (docScrollTop > 0) return false
  }
  let el = target instanceof Element ? target : target?.parentElement
  while (el && el !== container) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) {
      return false
    }
    el = el.parentElement
  }
  return true
}

function handleTouchStart(e) {
  if (isRefreshing.value) return
  // 仅当内容区及内部滚动容器全部处于顶部时触发
  if (!isAtScrollTop(e.target)) return
  // 如果触摸目标是 range 滑块，跳过下拉刷新，让滑块正常响应
  if (isRangeSliderTarget(e.target)) return
  const touch = e.touches?.[0]
  if (!touch) return
  pullTouchStartX = touch.clientX
  pullTouchStartY = touch.clientY
  pullTouchCurrentY = pullTouchStartY
  pullTargetEl = e.target
  isPullTracking = true
}

function handleTouchMove(e) {
  if (!isPullTracking || isRefreshing.value) return
  const touch = e.touches?.[0]
  if (!touch) return
  // 若滚动容器离开顶部，立即取消下拉刷新跟踪
  if (!isAtScrollTop(pullTargetEl)) {
    isPullTracking = false
    pullDistance.value = 0
    return
  }
  pullTouchCurrentY = touch.clientY
  const distY = pullTouchCurrentY - pullTouchStartY
  const distX = Math.abs(touch.clientX - pullTouchStartX)
  if (distY <= 0) {
    pullDistance.value = 0
    return
  }
  if (pullDistance.value === 0 && distX > distY) {
    isPullTracking = false
    return
  }
  pullDistance.value = Math.min(distY * 0.4, 140)
}

function handleTouchEnd() {
  if (!isPullTracking) return
  isPullTracking = false
  pullTargetEl = null

  if (pullDistance.value >= PULL_THRESHOLD) {
    doPullRefresh()
  } else {
    pullDistance.value = 0
  }
}

async function doPullRefresh() {
  isRefreshing.value = true
  // 保持指示器在阈值高度，确保用户能看到刷新动画
  pullDistance.value = PULL_THRESHOLD

  // 记住刷新前的音频播放状态
  const wasAudioPlaying = isAudioPlaying.value
  const wasAudioMuted = isAudioMuted.value

  try {
    // 停止音频
    if (wasAudioPlaying) await stopAudio()

    // 断开所有连接
    messageService.disconnect()
    speakingStatus.disconnectAllEventWs()
    fmoSync.stopAutoSyncTask()

    // 短暂等待确保断开完成
    await new Promise((r) => setTimeout(r, 300))

    // 重新连接
    connectEventsWebSocket()
    speakingStatus.setOnMessageCallback((data) => {
      messageService.handleNewMessageSummary(data)
    })

    if (settings.fmoAddress.value && settings.activeCapabilities.value.messaging) {
      messageService.connect(settings.fmoAddress.value, settings.protocol.value).catch((err) => {
        console.error('消息服务连接失败:', err)
      })
      messageService.getList(settings.fmoAddress.value, settings.protocol.value, 0).catch((err) => {
        console.error('获取消息列表失败:', err)
      })
    }

    // 重新启动定时同步
    fmoSync.startAutoSyncTask(getSyncAddresses)

    // 重新查询数据（重置分页，确保从第一页第一行开始查）
    if (dbLoaded.value) {
      dataQuery.resetPagination()
      await executeQuery()
      await updateStats()
    }

    // 恢复音频播放
    if (
      wasAudioPlaying &&
      settings.fmoAddress.value &&
      settings.activeCapabilities.value.audioStream
    ) {
      await _audioStore.startAudio(
        settings.fmoAddress.value,
        settings.protocol.value,
        wasAudioMuted,
        settings.audioVolume.value
      )
      if (isAudioPlaying.value && !isAudioMuted.value) {
        await setAudioVolumePlayer(settings.audioVolume.value)
      }
    }

    toast.success(t('common.pullRefresh.success'))
  } catch (err) {
    console.error('刷新失败:', err)
    toast.error(t('common.pullRefresh.failed'))
  } finally {
    isRefreshing.value = false
    pullDistance.value = 0
  }
}

const stationList = ref([])
const stationListLoading = ref(false)
const stationListFetchedAt = ref(null)
const stationListSourceKey = ref('')
const stationListCacheByKey = new Map()
const stationImport = ref({ visible: false, status: '', failed: false, error: '' })
const stationImportCloseSeconds = ref(null)
let stationImportCloseTimer = null
let stationImportCountdownTimer = null

// Station 状态
const stationBusy = ref(false)
const backupBusy = ref(false)
const backupProgress = ref(0)
const backupStatusText = ref('')
const backupError = ref('')
const repairingData = ref(false)

// 消息未读状态
const hasUnreadMessages = computed(() => {
  return messageService.messageList.some((msg) => !msg.isRead)
})

// Composables
const {
  dbLoaded,
  dbCount,
  availableFromCallsigns,
  selectedFromCallsign,
  importProgress,
  loading,
  error,
  totalLogs,
  todayLogs,
  uniqueCallsigns,
  updateStats,
  tryRestoreDirectory,
  selectFiles,
  clearAllData,
  repairAbnormalData
} = useDbManager()

function normalizeCallsign(callsign) {
  return typeof callsign === 'string' ? callsign.trim().toUpperCase() : ''
}

// settings：内联 useSettings 薄层（store + storeToRefs）
const _settingsStore = useSettingsStore()
const _settingsRefs = storeToRefs(_settingsStore)
const settings = {
  fmoAddress: _settingsRefs.fmoAddress,
  protocol: _settingsRefs.protocol,
  activeSourceType: _settingsRefs.activeSourceType,
  activeCapabilities: _settingsRefs.activeCapabilities,
  todayContactedCallsigns: _settingsRefs.todayContactedCallsigns,
  remoteControlUrl: _settingsRefs.remoteControlUrl,
  addressList: _settingsRefs.addressList,
  activeAddressId: _settingsRefs.activeAddressId,
  activeAddress: _settingsRefs.activeAddress,
  contactCounts: _settingsRefs.contactCounts,
  selectedAddressIds: _settingsRefs.selectedAddressIds,
  multiSelectMode: _settingsRefs.multiSelectMode,
  audioVolume: _settingsRefs.audioVolume,
  audioPlaying: _settingsRefs.audioPlaying,
  isHttps: _settingsStore.isHttps,
  isMobileDevice: _settingsStore.isMobileDevice,
  initFmoAddress: _settingsStore.initFmoAddress,
  validateAndSaveFmoAddress: _settingsStore.validateAndSaveFmoAddress,
  backupLogs: _settingsStore.backupLogs,
  loadTodayContactedCallsigns: _settingsStore.loadTodayContactedCallsigns,
  loadContactCounts: _settingsStore.loadContactCounts,
  addFmoAddress: _settingsStore.addFmoAddress,
  updateFmoAddress: _settingsStore.updateFmoAddress,
  deleteFmoAddress: _settingsStore.deleteFmoAddress,
  selectFmoAddress: _settingsStore.selectFmoAddress,
  clearAllAddresses: _settingsStore.clearAllAddresses,
  refreshUserInfo: _settingsStore.refreshUserInfo,
  updateAddressCallsign: _settingsStore.updateAddressCallsign,
  validateConnection: _settingsStore.validateConnection,
  toggleAddressSelection: _settingsStore.toggleAddressSelection,
  setMultiSelectMode: _settingsStore.setMultiSelectMode,
  setActiveAddressId: _settingsStore.setActiveAddressId,
  setAudioVolume: _settingsStore.setAudioVolume,
  setAudioPlaying: _settingsStore.setAudioPlaying
}

// speakingStatus：内联 useSpeakingStatus 薄层
const _speakingStore = useSpeakingStatusStore()
const _speakingRefs = storeToRefs(_speakingStore)
const speakingStatus = {
  currentSpeaker: _speakingRefs.currentSpeaker,
  currentSpeakerGrid: _speakingRefs.currentSpeakerGrid,
  currentSpeakerAddress: _speakingRefs.currentSpeakerAddress,
  isHostSpeaking: _speakingRefs.isHostSpeaking,
  speakingHistory: _speakingRefs.speakingHistory,
  allSpeakingHistories: _speakingRefs.allSpeakingHistories,
  allCurrentSpeakers: _speakingRefs.allCurrentSpeakers,
  primaryAddressId: _speakingRefs.primaryAddressId,
  primaryServerInfo: _speakingRefs.primaryServerInfo,
  primaryConnected: _speakingRefs.primaryConnected,
  eventsConnected: _speakingRefs.eventsConnected,
  connectEventWs: _speakingStore.connectEventWs,
  disconnectEventWs: _speakingStore.disconnectEventWs,
  connectMultipleEventWs: _speakingStore.connectMultipleEventWs,
  disconnectAllEventWs: _speakingStore.disconnectAllEventWs,
  getSpeakingHistoryFor: _speakingStore.getSpeakingHistoryFor,
  isAddressConnected: _speakingStore.isAddressConnected,
  getServerInfo: _speakingStore.getServerInfo,
  updateServerInfo: _speakingStore.updateServerInfo,
  setOnMessageCallback: _speakingStore.setOnMessageCallback,
  clearSpeakingHistory: _speakingStore.clearSpeakingHistory
}

const dataQuery = useDataQuery()
const callsignRecords = useCallsignRecords()

// 消息服务
const messageService = useMessageStore()

// Passport 章册共享缓存（按需懒加载，供顶部发言条与发言历史弹框共用）
const EMPTY_PASSPORT_CONTACT_COUNTS = new Map()
const passportStampsStoreRef = shallowRef(null)
let passportStampsStorePromise = null

function ensurePassportStampsStore() {
  if (passportStampsStoreRef.value) {
    return Promise.resolve(passportStampsStoreRef.value)
  }
  if (!passportStampsStorePromise) {
    passportStampsStorePromise = import('../stores/passportStampsStore')
      .then(({ usePassportStampsStore }) => {
        const store = usePassportStampsStore()
        passportStampsStoreRef.value = store
        return store
      })
      .finally(() => {
        passportStampsStorePromise = null
      })
  }
  return passportStampsStorePromise
}

const passportContactCounts = computed(
  () => passportStampsStoreRef.value?.hitCountMapByDevice || EMPTY_PASSPORT_CONTACT_COUNTS
)

watch(
  [
    settings.addressList,
    settings.activeAddressId,
    settings.multiSelectMode,
    settings.selectedAddressIds
  ],
  ([addresses, activeId, isMulti, selectedIds]) => {
    const targetIds = isMulti ? selectedIds : activeId ? [activeId] : []
    const passportIds = targetIds.filter((id) => {
      const addr = addresses.find((a) => a.id === id)
      return addr?.sourceType === 'passport'
    })
    if (passportIds.length === 0) return
    void ensurePassportStampsStore()
      .then((store) => {
        for (const id of passportIds) {
          void store.loadStamps(id, { force: false, silent: true })
        }
      })
      .catch(() => {})
  },
  { immediate: true }
)

const passportStampRefreshTimers = new Map()

function schedulePassportStampsSilentRefresh(sourceId) {
  const prevTimer = passportStampRefreshTimers.get(sourceId)
  if (prevTimer) clearTimeout(prevTimer)
  const timer = setTimeout(() => {
    passportStampRefreshTimers.delete(sourceId)
    void ensurePassportStampsStore()
      .then((store) => {
        void store.loadStamps(sourceId, { force: true, silent: true })
      })
      .catch(() => {})
  }, 1500)
  passportStampRefreshTimers.set(sourceId, timer)
}

function clearPassportStampRefreshTimers() {
  for (const timer of passportStampRefreshTimers.values()) {
    clearTimeout(timer)
  }
  passportStampRefreshTimers.clear()
}

const _unsubPassportQsoStamps = getBridge().engine.events.on('realtime:stamp', (ev) => {
  if (!ev.sourceId || !ev.callsign) return
  const addr = settings.addressList.value.find((a) => a.id === ev.sourceId)
  if (addr?.sourceType === 'passport') {
    if (ev.stampId) {
      void ensurePassportStampsStore()
        .then((store) => {
          store.recordStampStyle(ev.sourceId, ev.callsign, ev.stampId)
        })
        .catch(() => {})
    }
    schedulePassportStampsSilentRefresh(ev.sourceId)
  }
})

// 音频播放：直连 audioPlayerStore
const _audioStore = useAudioPlayerStore()
const _audioRefs = storeToRefs(_audioStore)
const isAudioPlaying = _audioRefs.isPlaying
const isAudioMuted = _audioRefs.isMuted
const toggleAudio = _audioStore.toggleAudio
const stopAudio = _audioStore.stopAudio
const setAudioVolumePlayer = _audioStore.setVolume
const resumeAudio = _audioStore.resumeAudio
const updateSpeakerInfo = _audioStore.updateSpeakerInfo
const setAudioHostMuted = _audioStore.setHostMuted

// fmoSync：内联 useFmoSync 薄层（setContext + storeToRefs + onUnmounted teardown）
const _syncStore = useSyncStore()
_syncStore.reset()
_syncStore.setContext({
  onSyncComplete: async ({ callsigns, syncedCount }) => {
    if (callsigns.length > 0) {
      availableFromCallsigns.value = callsigns
      if (!selectedFromCallsign.value) {
        selectedFromCallsign.value = normalizeCallsign(callsigns[0])
      }
      dbLoaded.value = true
      dbCount.value = callsigns.length
    }
    if (syncedCount > 0) {
      // 重置分页状态，确保同步后从第1页重新加载
      dataQuery.resetPagination()
      await executeQuery()
      // 更新顶部统计数据
      await updateStats()
      await refreshContactIndicators()
      // 如果通联记录弹框正在打开，自动刷新数据
      if (callsignRecords.showCallsignModal.value) {
        await callsignRecords.loadCallsignRecords(selectedFromCallsign.value)
      }
    }
  },
  getSpeakingHistory: (addressId) => speakingStatus.getSpeakingHistoryFor(addressId),
  getSelectedFromCallsign: () => selectedFromCallsign.value,
  getAddressCallsign: (addressId) => {
    const address = settings.addressList.value.find((item) => item.id === addressId)
    return normalizeCallsign(address?.userInfo?.callsign)
  },
  onAddressCallsign: (addressId, callsign, updateCurrent = true) => {
    if (updateCurrent && addressId === settings.activeAddressId.value) {
      selectedFromCallsign.value = callsign
    }
    settings.updateAddressCallsign(addressId, callsign)
  },
  getDbLoaded: () => dbLoaded.value,
  getTotalLogs: () => totalLogs.value,
  getEventsConnected: (addressId) => speakingStatus.isAddressConnected(addressId)
})
const _syncRefs = storeToRefs(_syncStore)
const fmoSync = {
  syncing: _syncRefs.syncing,
  syncStatus: _syncRefs.syncStatus,
  autoSyncMessage: _syncRefs.autoSyncMessage,
  syncFailedRecords: _syncRefs.syncFailedRecords,
  multiSyncProgress: _syncRefs.multiSyncProgress,
  syncToday: _syncStore.syncToday,
  syncIncremental: _syncStore.syncIncremental,
  syncFull: _syncStore.syncFull,
  syncMultiple: _syncStore.syncMultiple,
  startAutoSyncTask: _syncStore.startAutoSyncTask,
  stopAutoSyncTask: _syncStore.stopAutoSyncTask,
  showAutoSyncMessage: _syncStore.showAutoSyncMessage
}

// 计算当前查询类型（根据路由名称映射）
const routeToQueryType = {
  logs: 'all',
  top20: 'top20Summary',
  oldFriends: 'oldFriends'
}

async function refreshContactIndicators(callsign = selectedFromCallsign.value) {
  await Promise.all([
    settings.loadTodayContactedCallsigns(callsign),
    settings.loadContactCounts(callsign)
  ])
}

// 统一监听路由变化：关闭非仪表盘全屏（含切回 Passport 不支持的 /dashboard），并同步查询类型与执行查询
watch(
  () => route.name,
  async (newName, oldName) => {
    if (
      (newName !== 'dashboard' && newName !== 'passport') ||
      (newName === 'dashboard' && settings.activeSourceType.value === 'passport')
    ) {
      isDashboardFullscreen.value = false
    }
    const queryType = routeToQueryType[newName]
    if (queryType && dataQuery.currentQueryType.value !== queryType) {
      dataQuery.currentQueryType.value = queryType
      dataQuery.handleQueryTypeChange()
      if (newName !== oldName && dbLoaded.value) {
        await executeQuery()
      }
    }
  }
)

watch(
  () => settings.activeSourceType.value,
  (nextType) => {
    if (route.name === 'dashboard' && nextType === 'passport') {
      isDashboardFullscreen.value = false
    }
  }
)

// 查询方法
async function executeQuery() {
  await dataQuery.executeQuery(selectedFromCallsign.value, dbLoaded.value)
}

// 呼号自动推断：根据当前激活地址的 userInfo 自动推断
function inferFromCallsign() {
  const activeAddr = settings.activeAddress.value
  const callsignFromAddr = normalizeCallsign(activeAddr?.userInfo?.callsign)

  if (callsignFromAddr) {
    selectedFromCallsign.value = callsignFromAddr
  } else if (availableFromCallsigns.value.length > 0) {
    // 退回到第一个可用呼号
    selectedFromCallsign.value = availableFromCallsigns.value[0]
  }
}

// 复用 QsoEngine 连接池中的 StationControl 能力（FMO / Passport 通用）
function createStationClient() {
  if (!settings.fmoAddress.value) return null
  const host = normalizeHost(settings.fmoAddress.value)
  return getFmoStationControl(host, settings.protocol.value, settings.activeSourceType.value)
}

function isStationSwitchSuccess(result) {
  return result?.result === 0 || result?.ok === true
}

let stationSwitchRefreshTimer = null

function clearStationSwitchRefreshTimer() {
  if (stationSwitchRefreshTimer) {
    clearTimeout(stationSwitchRefreshTimer)
    stationSwitchRefreshTimer = null
  }
}

async function refreshStationAfterSwitch(result) {
  const primaryId = speakingStatus.primaryAddressId.value
  if (!primaryId) return
  clearStationSwitchRefreshTimer()
  if (result?.async) {
    stationSwitchRefreshTimer = setTimeout(() => {
      stationSwitchRefreshTimer = null
      if (speakingStatus.primaryAddressId.value === primaryId) {
        void speakingStatus.getServerInfo(primaryId, true, true)
      }
    }, 1500)
    return
  }
  await speakingStatus.getServerInfo(primaryId, true)
}

async function handleStationPrev() {
  if (stationBusy.value) return
  const client = createStationClient()
  if (!client) return

  stationBusy.value = true
  try {
    const result = await client.prevStation()
    if (isStationSwitchSuccess(result)) {
      await refreshStationAfterSwitch(result)
    }
  } catch (err) {
    console.error('切换上一个服务器失败:', err)
    toast.error(
      err?.message
        ? `${t('realtime.station.prevFailed')}: ${err.message}`
        : t('realtime.station.prevFailed')
    )
  } finally {
    stationBusy.value = false
  }
}

async function handleStationNext() {
  if (stationBusy.value) return
  const client = createStationClient()
  if (!client) return

  stationBusy.value = true
  try {
    const result = await client.nextStation()
    if (isStationSwitchSuccess(result)) {
      await refreshStationAfterSwitch(result)
    }
  } catch (err) {
    console.error('切换下一个服务器失败:', err)
    toast.error(
      err?.message
        ? `${t('realtime.station.nextFailed')}: ${err.message}`
        : t('realtime.station.nextFailed')
    )
  } finally {
    stationBusy.value = false
  }
}

const currentStationListKey = computed(() => {
  const host = settings.fmoAddress.value ? normalizeHost(settings.fmoAddress.value) : ''
  if (!host) return ''
  return `${settings.activeSourceType.value || 'fmo'}:${host}`
})

let persistedStationListCache = null
let stationListReqSeq = 0
let stationListLoadingKey = ''

function tryRestoreStationListCacheForKey(key) {
  if (!key || !persistedStationListCache || stationList.value.length > 0) return false
  const matchesCurrent = persistedStationListCache.sourceKey
    ? persistedStationListCache.sourceKey === key
    : settings.activeSourceType.value !== 'passport'
  if (!matchesCurrent) return false
  stationList.value = persistedStationListCache.list
  stationListFetchedAt.value = persistedStationListCache.fetchedAt
  stationListSourceKey.value = key
  if (persistedStationListCache.fetchedAt) {
    stationListCacheByKey.set(key, {
      list: persistedStationListCache.list,
      fetchedAt: persistedStationListCache.fetchedAt
    })
  }
  return true
}

// 从 @fmologs/app-data 异步恢复缓存的服务器列表（仅当与当前设备匹配时使用）
void getBridge()
  .appData.cache.getStationListCache()
  .then((cached) => {
    if (!cached) return
    persistedStationListCache = cached
    tryRestoreStationListCacheForKey(currentStationListKey.value)
  })
  .catch((e) => {
    console.error('读取服务器列表缓存失败:', e)
  })

// 切换设备（如 FMO ↔ Passport 或更换地址）时，同步切换或清空服务器列表
watch(currentStationListKey, (nextKey, prevKey) => {
  if (nextKey === prevKey) return
  stationListLoading.value = false
  stationListLoadingKey = ''
  const cached = nextKey ? stationListCacheByKey.get(nextKey) : null
  if (cached) {
    stationList.value = cached.list
    stationListFetchedAt.value = cached.fetchedAt
    stationListSourceKey.value = nextKey
  } else {
    stationList.value = []
    stationListFetchedAt.value = null
    stationListSourceKey.value = ''
    tryRestoreStationListCacheForKey(nextKey)
  }
  if (showStationList.value && nextKey) {
    const expired =
      !stationListFetchedAt.value || Date.now() - stationListFetchedAt.value > 60 * 60 * 1000
    if (expired) {
      void fetchAllStations()
    }
  }
})

function handleOpenStationList() {
  showStationList.value = true
  const key = currentStationListKey.value
  const staleSource = stationListSourceKey.value !== key
  if (staleSource) {
    const cached = key ? stationListCacheByKey.get(key) : null
    if (cached) {
      stationList.value = cached.list
      stationListFetchedAt.value = cached.fetchedAt
      stationListSourceKey.value = key
    } else {
      stationList.value = []
      stationListFetchedAt.value = null
      stationListSourceKey.value = ''
      tryRestoreStationListCacheForKey(key)
    }
  }
  const expired =
    stationListSourceKey.value !== key ||
    !stationListFetchedAt.value ||
    Date.now() - stationListFetchedAt.value > 60 * 60 * 1000
  if (expired) {
    fetchAllStations()
  }
}

function handleCloseStationList() {
  showStationList.value = false
}

async function fetchAllStations() {
  const requestKey = currentStationListKey.value
  if (stationListLoading.value && stationListLoadingKey === requestKey) return
  const client = createStationClient()
  if (!client) return
  const seq = ++stationListReqSeq
  stationListLoadingKey = requestKey
  const requestSourceType = settings.activeSourceType.value
  stationListLoading.value = true
  try {
    let mergedList
    if (requestSourceType === 'passport') {
      // Passport 目前不支持收藏，单次拉取即可
      const list = await client.getAllStations()
      mergedList = list.map((station) => ({
        ...station,
        isPinned: false
      }))
    } else {
      const [list, pinnedList] = await Promise.all([
        client.getAllStations(),
        client.getPinnedStations()
      ])

      // 将收藏信息合并到服务器列表
      const pinnedUids = new Set(pinnedList.map((s) => s.uid))
      mergedList = list.map((station) => ({
        ...station,
        isPinned: pinnedUids.has(station.uid)
      }))
    }

    const fetchedAt = Date.now()
    if (requestKey) {
      stationListCacheByKey.set(requestKey, { list: mergedList, fetchedAt })
    }
    // 若请求期间已发起新请求或已切换设备，不覆盖新设备的列表
    if (seq !== stationListReqSeq || requestKey !== currentStationListKey.value) return mergedList

    stationList.value = mergedList
    stationListFetchedAt.value = fetchedAt
    stationListSourceKey.value = requestKey
    // 写入 @fmologs/app-data 缓存
    try {
      await getBridge().appData.cache.setStationListCache({
        list: stationList.value,
        fetchedAt: stationListFetchedAt.value,
        sourceKey: requestKey
      })
    } catch (e) {
      console.error('保存服务器列表缓存失败:', e)
    }
    return mergedList
  } catch (e) {
    if (seq === stationListReqSeq && requestKey === currentStationListKey.value) {
      console.error('获取服务器列表失败:', e)
      toast.error(
        e?.message
          ? `${t('realtime.station.refreshListFailed')}: ${e.message}`
          : t('realtime.station.refreshListFailed')
      )
    }
    return null
  } finally {
    if (seq === stationListReqSeq) {
      stationListLoading.value = false
      stationListLoadingKey = ''
    }
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function getImportFailureMessage(result, verify) {
  const messages = {
    '-1': t('realtime.station.importErrInvalidPacket'),
    '-2': t('realtime.station.importErrNoLocation'),
    '-3': t('realtime.station.importErrNotV4'),
    '-4': t('realtime.station.importErrCertNotReady'),
    '-5': t('realtime.station.importErrNotStation'),
    '-6': t('realtime.station.importErrParseFailed')
  }
  if (result === -7 && verify === -13) return t('realtime.station.importErrInvalidSig')
  return messages[String(result)] || t('realtime.station.importErrVerifyFailed')
}

function clearStationImportCloseSchedule() {
  clearTimeout(stationImportCloseTimer)
  clearInterval(stationImportCountdownTimer)
  stationImportCloseTimer = null
  stationImportCountdownTimer = null
  stationImportCloseSeconds.value = null
}

function closeStationImport() {
  clearStationImportCloseSchedule()
  stationImport.value.visible = false
}

function closeStationImportAfter(milliseconds) {
  clearStationImportCloseSchedule()
  stationImportCloseSeconds.value = Math.ceil(milliseconds / 1000)
  stationImportCountdownTimer = setInterval(() => {
    stationImportCloseSeconds.value = Math.max(1, stationImportCloseSeconds.value - 1)
  }, 1000)
  stationImportCloseTimer = setTimeout(() => {
    closeStationImport()
  }, milliseconds)
}

function createStationImportEventWaiter(addressId, timeout = 25000) {
  let settled = false
  let unsubscribeMessage = null
  let unsubscribeStatus = null
  let resolveReady
  let rejectReady
  let resolveResult
  let rejectResult
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  const result = new Promise((resolve, reject) => {
    resolveResult = resolve
    rejectResult = reject
  })
  const cleanup = () => {
    clearTimeout(timer)
    unsubscribeMessage?.()
    unsubscribeStatus?.()
  }
  const fail = (error) => {
    if (settled) return
    settled = true
    cleanup()
    rejectReady(error)
    rejectResult(error)
  }
  const succeed = (data) => {
    if (settled) return
    settled = true
    cleanup()
    resolveReady()
    resolveResult(data)
  }
  const engineEvents = getBridge().engine.events
  unsubscribeMessage = engineEvents.on('realtime:stationImport', (ev) => {
    if (ev.sourceId !== addressId) return
    succeed(ev.data || {})
  })
  unsubscribeStatus = engineEvents.on('connection:state', (snap) => {
    if (snap.sourceId === addressId && snap.status === 'connected') resolveReady()
  })
  const timer = setTimeout(() => fail(new Error(t('realtime.station.importErrTimeout'))), timeout)

  if (
    speakingStatus.primaryAddressId.value === addressId &&
    speakingStatus.primaryConnected.value
  ) {
    resolveReady()
  }

  return {
    ready,
    result,
    cancel() {
      fail(new Error(t('realtime.station.importErrCancelled')))
    }
  }
}

async function handleImportStation(station) {
  if (stationBusy.value || stationImport.value.visible) return
  const client = createStationClient()
  if (!client || typeof client.importRawStationPacket !== 'function') return

  stationBusy.value = true
  clearStationImportCloseSchedule()
  stationImport.value = {
    visible: true,
    status: t('realtime.station.importStatusImporting'),
    failed: false,
    error: ''
  }
  const addressId = speakingStatus.primaryAddressId.value
  if (!addressId) {
    stationImport.value.failed = true
    stationImport.value.error = t('realtime.station.importErrEventNotReady')
    closeStationImportAfter(5000)
    stationBusy.value = false
    return
  }
  let importWaiter = null

  try {
    importWaiter = createStationImportEventWaiter(addressId)
    // 若提交请求本身失败，结果 Promise 仍可能在稍后被取消；提前标记为已处理。
    importWaiter.result.catch(() => {})
    await importWaiter.ready
    const response = await client.importRawStationPacket(station.rawPacket)
    if (response?.result !== 0) throw new Error(t('realtime.station.importErrDeviceRejected'))

    const result = await importWaiter.result
    if (Number(result.result) !== 0) {
      throw new Error(getImportFailureMessage(Number(result.result), Number(result.verify)))
    }

    stationImport.value.status = t('realtime.station.importStatusWaitingRefresh')
    await wait(1500)
    stationImport.value.status = t('realtime.station.importStatusRefreshing')
    const refreshedList = await fetchAllStations()
    if (!refreshedList?.some((item) => String(item.uid) === String(station.uid))) {
      throw new Error(t('realtime.station.importErrNotFoundAfterRefresh'))
    }

    stationImport.value.status = t('realtime.station.importStatusSwitching')
    const switchResult = await client.setCurrentStation(station.uid)
    if (switchResult?.result !== 0) throw new Error(t('realtime.station.importErrSwitchFailed'))
    const primaryId = speakingStatus.primaryAddressId.value
    if (primaryId) {
      const current = await speakingStatus.getServerInfo(primaryId, true)
      if (String(current?.uid) !== String(station.uid))
        throw new Error(t('realtime.station.importErrSwitchConfirmFailed'))
    }
    stationImport.value.status = t('realtime.station.importStatusDone')
    closeStationImportAfter(1500)
  } catch (error) {
    console.error('导入信道失败:', error)
    stationImport.value.failed = true
    stationImport.value.error =
      error instanceof Error ? error.message : t('realtime.station.importErrRetry')
    closeStationImportAfter(5000)
  } finally {
    importWaiter?.cancel()
    stationBusy.value = false
  }
}

function handleRefreshStationList() {
  fetchAllStations()
}

async function handleStationSelect(uid) {
  if (stationBusy.value) return
  const client = createStationClient()
  if (!client) return

  stationBusy.value = true
  try {
    const result = await client.setCurrentStation(uid)
    if (isStationSwitchSuccess(result)) {
      await refreshStationAfterSwitch(result)
    }
  } catch (err) {
    console.error('设置当前服务器失败:', err)
    toast.error(
      err?.message
        ? `${t('realtime.station.switchFailed')}: ${err.message}`
        : t('realtime.station.switchFailed')
    )
  } finally {
    stationBusy.value = false
  }
}

// 回到顶部 - 带防抖的滚动处理
function handleScroll(event) {
  const eventTarget = event?.target
  const scrollElement =
    eventTarget &&
    typeof eventTarget.scrollTop === 'number' &&
    contentAreaRef.value?.contains(eventTarget)
      ? eventTarget
      : contentAreaRef.value

  activeScrollElement = scrollElement
  if (scrollTimer) clearTimeout(scrollTimer)
  scrollTimer = setTimeout(() => {
    showBackToTop.value = (scrollElement?.scrollTop || 0) > 200
  }, 100)
}

function scrollToTop() {
  const scrollElement = activeScrollElement || contentAreaRef.value
  if (scrollElement) {
    scrollElement.scrollTop = 0
  }
}

async function handleShowCallsignRecords(payload) {
  let callsign = payload
  let timestamp = null
  if (typeof payload === 'object' && payload !== null) {
    callsign = payload.callsign
    timestamp = payload.timestamp
  }
  await callsignRecords.showCallsignRecordsModal(callsign, selectedFromCallsign.value, timestamp)
}

// 数据库操作
function triggerFileInput() {
  fileInputRef.value?.click()
}

async function handleFileSelect(event) {
  const files = event.target.files
  const success = await selectFiles(files)
  if (success) {
    dataQuery.currentQueryType.value = 'all'
    dataQuery.currentPage.value = 1
    router.push('/logs')
    executeQuery()
  }
  event.target.value = ''
}

async function handleClearAllData() {
  const confirmed = await confirmDialog.show(t('common.app.confirmClearAllLogs'))
  if (!confirmed) {
    return
  }
  await clearAllData()
  dataQuery.queryResult.value = null
  dataQuery.top20Result.value = null
  dataQuery.oldFriendsResult.value = null
  dataQuery.searchKeyword.value = ''
  dataQuery.oldFriendsSearchKeyword.value = ''
}

async function handleRepairData() {
  const confirmed = await confirmDialog.show({
    title: t('common.app.repairTitle'),
    message: t('common.app.repairMessage'),
    confirmText: t('common.app.repairConfirm')
  })
  if (!confirmed || repairingData.value) return

  repairingData.value = true
  try {
    const result = await repairAbnormalData()
    dataQuery.queryResult.value = null
    dataQuery.top20Result.value = null
    dataQuery.oldFriendsResult.value = null
    dataQuery.searchKeyword.value = ''
    dataQuery.oldFriendsSearchKeyword.value = ''
    dataQuery.resetPagination()
    executeQuery()
    if (result.removed > 0) {
      toast.success(
        t('common.app.repairDoneRemoved', { removed: result.removed, repaired: result.repaired })
      )
    } else {
      toast.success(t('common.app.repairDoneClean'))
    }
  } catch (err) {
    toast.error(t('common.app.repairFailed', { reason: err?.message || err }))
  } finally {
    repairingData.value = false
  }
}

// 导出数据
async function handleExportData() {
  try {
    loading.value = true
    const result = await exportQsoToDb(selectedFromCallsign.value)
    loading.value = false
    if (result && result.displayPath) {
      toast.success(t('common.app.savedToPath', { path: result.displayPath }))
    }
  } catch (err) {
    loading.value = false
    toast.error(t('common.app.exportFailed', { reason: err.message }))
  }
}

async function handleExportFmoZip() {
  try {
    loading.value = true
    const result = await exportQsoToFmoZip(selectedFromCallsign.value)
    loading.value = false
    if (result && result.displayPath) {
      toast.success(t('common.app.savedToPath', { path: result.displayPath }))
    }
  } catch (err) {
    loading.value = false
    toast.error(t('common.app.exportFmoZipFailed', { reason: err.message }))
  }
}

// 导出ADIF文件
async function handleExportAdif() {
  try {
    loading.value = true
    const result = await exportQsoToAdif(selectedFromCallsign.value)
    loading.value = false
    if (result && result.displayPath) {
      toast.success(t('common.app.savedToPath', { path: result.displayPath }))
    }
  } catch (err) {
    loading.value = false
    toast.error(t('common.app.exportAdifFailed', { reason: err.message }))
  }
}

// 备份 FMO 日志（原生端在 App 内完成下载/分享，Web 端走浏览器下载）
async function handleBackupLogs() {
  backupBusy.value = true
  backupProgress.value = 0
  backupStatusText.value = t('common.app.backupStarting')
  backupError.value = ''
  try {
    const result = await settings.backupLogs((state) => {
      backupStatusText.value = state.message || ''
      backupProgress.value = Number(state.percent ?? 0)
      if (state.phase === 'completed') {
        backupStatusText.value = t('common.app.backupDone')
      }
      if (state.phase === 'error') {
        backupError.value = state.message || t('common.app.backupFailed')
      }
    })
    backupStatusText.value = t('common.app.backupDone')
    backupProgress.value = 100
    if (isAndroidNativeRuntimeAvailable() && result?.displayPath) {
      toast.success(t('common.app.savedToPath', { path: result.displayPath }))
    }
  } catch (err) {
    backupError.value = err.message || t('common.app.backupFailed')
    backupStatusText.value = backupError.value
  } finally {
    setTimeout(
      () => {
        backupBusy.value = false
        if (!backupError.value) {
          backupStatusText.value = ''
          backupProgress.value = 0
        }
      },
      backupError.value ? 0 : 1200
    )
  }
}

function syncMessageServiceForActiveDevice(clearOld = true) {
  if (clearOld) {
    messageService.clearMessages()
  }
  messageService.disconnect()
  speakingStatus.setOnMessageCallback((data) => {
    messageService.handleNewMessageSummary(data)
  })
  if (settings.fmoAddress.value && settings.activeCapabilities.value.messaging) {
    messageService.connect(settings.fmoAddress.value, settings.protocol.value).catch((err) => {
      console.error('消息服务连接失败:', err)
    })
    messageService.getList(settings.fmoAddress.value, settings.protocol.value, 0).catch((err) => {
      console.error('获取消息列表失败:', err)
    })
  }
}

// 数据源地址管理（FMO / Passport）
async function handleAddAddress({ name, host, protocol, sourceType }) {
  const result = await settings.addFmoAddress(name, host, protocol, sourceType || 'fmo')
  if (!result.success) {
    toast.warning(result.message)
    return
  }

  // 如果正在播放音频，先停止（地址切换需要重新连接）
  if (isAudioPlaying.value) {
    stopAudio()
  }

  // 添加成功后重连到新地址
  if (result.reconnect) {
    inferFromCallsign()
    fmoSync.stopAutoSyncTask()
    speakingStatus.connectEventWs(
      settings.fmoAddress.value,
      settings.protocol.value,
      settings.activeAddressId.value || 'single',
      settings.activeSourceType.value
    )
    syncMessageServiceForActiveDevice(true)
    fmoSync.startAutoSyncTask(getSyncAddresses)
  }
}

async function handleUpdateAddress({ id, name, host, protocol, sourceType }) {
  const prevAddr = settings.addressList.value.find((a) => a.id === id)
  const prevHost = prevAddr?.host || ''
  const prevProtocol = prevAddr?.protocol || ''
  const prevSourceType = prevAddr?.sourceType || 'fmo'

  const result = await settings.updateFmoAddress(id, name, host, protocol, sourceType)
  if (!result.success) {
    toast.warning(result.message)
    return
  }

  const updatedAddr = settings.addressList.value.find((a) => a.id === id)
  const endpointChanged =
    Boolean(updatedAddr) &&
    (updatedAddr.host !== prevHost ||
      updatedAddr.protocol !== prevProtocol ||
      (updatedAddr.sourceType || 'fmo') !== prevSourceType)
  const isActive = id === settings.activeAddressId.value
  const isSelected =
    settings.multiSelectMode.value && settings.selectedAddressIds.value.includes(id)

  if (isActive) inferFromCallsign()

  if (endpointChanged && (isActive || isSelected)) {
    if (isActive && isAudioPlaying.value) {
      stopAudio()
    }
    connectEventsWebSocket()
    if (isActive) {
      syncMessageServiceForActiveDevice(true)
    } else {
      speakingStatus.setOnMessageCallback((data) => {
        messageService.handleNewMessageSummary(data)
      })
    }
  }
}

async function handleDeleteAddress(id) {
  const result = await settings.deleteFmoAddress(id)
  if (!result.success) {
    toast.warning(result.message)
    return
  }

  // 如果正在播放音频，先停止（地址切换需要重新连接）
  if (isAudioPlaying.value) {
    stopAudio()
  }

  // 如果删除的是当前选中地址，需要重连
  if (result.reconnect) {
    if (settings.multiSelectMode.value && settings.selectedAddressIds.value.length > 0) {
      // 多选模式：重建 events 连接
      speakingStatus.disconnectAllEventWs()
      const selectedAddresses = settings.addressList.value
        .filter((a) => settings.selectedAddressIds.value.includes(a.id))
        .map((a) => ({
          id: a.id,
          host: a.host,
          protocol: a.protocol,
          sourceType: a.sourceType || 'fmo'
        }))
      speakingStatus.connectMultipleEventWs(selectedAddresses, settings.activeAddressId.value)
    } else if (settings.fmoAddress.value) {
      // 单选模式：连接到新的选中地址
      speakingStatus.connectEventWs(
        settings.fmoAddress.value,
        settings.protocol.value,
        settings.activeAddressId.value || 'single',
        settings.activeSourceType.value
      )
    } else {
      // 没有地址了，断开所有连接
      speakingStatus.disconnectAllEventWs()
    }

    syncMessageServiceForActiveDevice(true)
    // 定时同步不需要重启（因为用的是 getAddresses 函数，自动获取最新地址）
  } else {
    // 非当前主地址被删除时，同步断开其在 speakingStore 中可能仍活跃的 /events 连接
    speakingStatus.disconnectEventWs(id)
  }
}

async function handleSelectAddress(id) {
  // 如果正在播放音频，先停止（地址切换需要重新连接）
  if (isAudioPlaying.value) {
    stopAudio()
  }

  const result = await settings.selectFmoAddress(id)

  if (result.success) {
    inferFromCallsign()
    if (result.reconnect) {
      // 切换主服务器时需要重建 events 连接（因为 primaryId 变了）
      if (settings.multiSelectMode.value && settings.selectedAddressIds.value.length > 0) {
        // 多选模式：重建所有 events 连接
        speakingStatus.disconnectAllEventWs()
        const selectedAddresses = settings.addressList.value
          .filter((a) => settings.selectedAddressIds.value.includes(a.id))
          .map((a) => ({
            id: a.id,
            host: a.host,
            protocol: a.protocol,
            sourceType: a.sourceType || 'fmo'
          }))
        speakingStatus.connectMultipleEventWs(selectedAddresses, id)
      } else {
        // 单选模式：使用真实地址 ID，避免重建连接池已有连接
        speakingStatus.connectEventWs(
          settings.fmoAddress.value,
          settings.protocol.value,
          settings.activeAddressId.value || 'single',
          settings.activeSourceType.value
        )
      }

      syncMessageServiceForActiveDevice(true)
      // 定时同步不需要重启（因为用的是 getAddresses 函数，自动获取最新地址）
    }
  } else {
    toast.warning(result.message)
  }
}

async function handleClearAllAddresses() {
  const result = await settings.clearAllAddresses()
  if (!result.success) {
    toast.warning(result.message)
    return
  }

  // 如果正在播放音频，先停止
  if (isAudioPlaying.value) {
    stopAudio()
  }

  // 断开连接并停止同步任务
  if (result.reconnect) {
    speakingStatus.disconnectAllEventWs()
    messageService.clearMessages()
    messageService.disconnect()
    fmoSync.stopAutoSyncTask()
  }
}

async function handleRefreshUserInfo(id, onDone) {
  const result = await settings.refreshUserInfo(id)

  if (result.success) {
    toast.success(result.message)
  } else {
    toast.error(result.message)
  }
  onDone?.()
}

async function handleSyncDays(days = 1) {
  try {
    await fmoSync.syncToday(
      settings.fmoAddress.value,
      settings.protocol.value,
      days,
      settings.activeAddressId.value || undefined,
      settings.activeSourceType.value
    )
  } catch (err) {
    dataQuery.error.value = t('common.app.syncFailed', { reason: err.message })
  }
}

async function handleSyncIncremental() {
  try {
    await fmoSync.syncIncremental(
      settings.fmoAddress.value,
      settings.protocol.value,
      settings.activeAddressId.value || undefined,
      settings.activeSourceType.value
    )
  } catch (err) {
    dataQuery.error.value = t('common.app.syncIncrementalFailed', { reason: err.message })
  }
}

async function handleSyncFull() {
  try {
    await fmoSync.syncFull(
      settings.fmoAddress.value,
      settings.protocol.value,
      settings.activeAddressId.value || undefined,
      settings.activeSourceType.value
    )
  } catch (err) {
    dataQuery.error.value = t('common.app.syncFullFailed', { reason: err.message })
  }
}

// 多地址同步处理
async function handleSyncMultiple({ syncType, days }) {
  // 获取选中的地址对象（过滤掉不支持 QSO 日志同步的 Passport 设备）
  const selectedIds = settings.selectedAddressIds.value
  const addresses = settings.addressList.value.filter(
    (addr) => selectedIds.includes(addr.id) && addr.sourceType !== 'passport'
  )

  if (addresses.length === 0) {
    toast.error(t('common.app.noAddressSelected'))
    return
  }

  try {
    await fmoSync.syncMultiple(addresses, syncType, days)
    inferFromCallsign()

    // 同步完成后，检查失败的地址并取消选中
    const failedResults = fmoSync.multiSyncProgress.value.results.filter((r) => !r.success)
    if (failedResults.length > 0) {
      // 取消选中失败的地址
      for (const result of failedResults) {
        if (settings.selectedAddressIds.value.includes(result.addressId)) {
          settings.toggleAddressSelection(result.addressId)
        }
      }
      // 显示失败提示
      const failedNames = failedResults.map((r) => r.name).join('、')
      toast.error(t('common.app.multiSyncPartialFailed', { names: failedNames }))
    }
  } catch (err) {
    dataQuery.error.value = t('common.app.multiSyncFailed', { reason: err.message })
  }
}

// 多选模式下验证并选中地址
async function handleValidateAndSelect({ id, host, protocol, sourceType, onDone }) {
  try {
    // 测试连接
    const isConnected = await settings.validateConnection(host, protocol, sourceType || 'fmo')

    if (isConnected) {
      inferFromCallsign()
      // 连接成功，先完成选中持久化再同步连接，避免与 refreshSources 竞态
      await settings.toggleAddressSelection(id)

      const selectedAddresses = settings.addressList.value
        .filter((a) => settings.selectedAddressIds.value.includes(a.id) || a.id === id)
        .map((a) => ({
          id: a.id,
          host: a.host,
          protocol: a.protocol,
          sourceType: a.sourceType || 'fmo'
        }))
      const activeInSelected = selectedAddresses.some(
        (a) => a.id === settings.activeAddressId.value
      )
      const primaryId = activeInSelected
        ? settings.activeAddressId.value
        : selectedAddresses[0]?.id || ''
      speakingStatus.connectMultipleEventWs(selectedAddresses, primaryId)
    } else {
      // 连接失败，显示提示
      toast.error(t('common.app.connectFailedHost', { host }))
    }
  } catch (err) {
    toast.error(t('common.app.connectValidateFailed', { reason: err.message }))
  } finally {
    onDone?.()
  }
}

// 处理多选模式切换
async function handleSetMultiSelectMode(value) {
  const oldMode = settings.multiSelectMode.value
  const newMode = value
  const prevActiveId = settings.activeAddressId.value
  const prevSourceType = settings.activeSourceType.value

  // 如果正在播放音频，先停止（地址切换需要重新连接）
  if (isAudioPlaying.value) {
    stopAudio()
  }

  // 先更新设置
  await settings.setMultiSelectMode(value)

  // 如果模式发生变化，重建 events 连接和定时同步
  if (oldMode !== newMode) {
    if (newMode) {
      // 从单选切到多选
      if (settings.selectedAddressIds.value.length > 0) {
        const selectedAddresses = settings.addressList.value
          .filter((a) => settings.selectedAddressIds.value.includes(a.id))
          .map((a) => ({
            id: a.id,
            host: a.host,
            protocol: a.protocol,
            sourceType: a.sourceType || 'fmo'
          }))
        if (
          selectedAddresses.length > 0 &&
          !selectedAddresses.some((a) => a.id === settings.activeAddressId.value)
        ) {
          await settings.setActiveAddressId(selectedAddresses[0].id)
        }
        speakingStatus.connectMultipleEventWs(selectedAddresses, settings.activeAddressId.value)
      } else {
        speakingStatus.disconnectAllEventWs()
      }
    } else {
      // 从多选切到单选
      if (settings.fmoAddress.value) {
        speakingStatus.connectEventWs(
          settings.fmoAddress.value,
          settings.protocol.value,
          settings.activeAddressId.value || 'single',
          settings.activeSourceType.value
        )
      } else {
        speakingStatus.disconnectAllEventWs()
      }
    }

    inferFromCallsign()

    if (newMode && settings.selectedAddressIds.value.length === 0) {
      messageService.clearMessages()
      messageService.disconnect()
    } else if (
      prevActiveId !== settings.activeAddressId.value ||
      prevSourceType !== settings.activeSourceType.value
    ) {
      syncMessageServiceForActiveDevice(true)
    }

    // 重建定时同步（使用新的 getAddresses 函数）
    fmoSync.stopAutoSyncTask()
    fmoSync.startAutoSyncTask(getSyncAddresses)
  }
}

// 处理地址选择切换（多选模式下）
async function handleToggleAddressSelection(id) {
  const isCurrentlySelected = settings.selectedAddressIds.value.includes(id)
  const prevActiveId = settings.activeAddressId.value
  const prevSourceType = settings.activeSourceType.value

  // 如果正在播放音频，先停止（地址切换需要重新连接）
  if (isAudioPlaying.value) {
    stopAudio()
  }

  // 执行 toggle
  await settings.toggleAddressSelection(id)

  // 如果是取消选择，需要清理连接和数据
  if (isCurrentlySelected) {
    // 断开该服务器的 events 连接并清理发言数据
    speakingStatus.disconnectEventWs(id)

    // 判断是否需要切换主服务器
    const remainingSelected = settings.selectedAddressIds.value
    const wasPrimary = id === settings.activeAddressId.value

    if (wasPrimary && remainingSelected.length > 0) {
      // 切换主服务器到剩余选中中 numId 最小的
      const smallestAddr = settings.addressList.value
        .filter((a) => remainingSelected.includes(a.id))
        .sort((a, b) => (a.numId || Infinity) - (b.numId || Infinity))[0]

      if (smallestAddr) {
        // 设置新的主服务器
        await settings.setActiveAddressId(smallestAddr.id)
      }
      inferFromCallsign()
    }

    // 重建剩余服务器的 events 连接
    if (remainingSelected.length > 0) {
      connectEventsWebSocket()
    } else {
      speakingStatus.disconnectAllEventWs()
    }

    if (remainingSelected.length === 0) {
      messageService.clearMessages()
      messageService.disconnect()
    } else if (
      prevActiveId !== settings.activeAddressId.value ||
      prevSourceType !== settings.activeSourceType.value
    ) {
      syncMessageServiceForActiveDevice(true)
    }

    // 重启同步任务
    fmoSync.stopAutoSyncTask()
    if (remainingSelected.length > 0) {
      fmoSync.startAutoSyncTask(getSyncAddresses)
    }
  } else {
    // 新增选择：重建连接以包含新服务器
    connectEventsWebSocket()
  }
}

// 监听
watch(showSpeakingHistory, async (newValue) => {
  if (newValue) {
    await refreshContactIndicators()
  }
})

watch(
  () => selectedFromCallsign.value,
  async (newVal) => {
    await refreshContactIndicators(newVal)
  }
)

// 监听 activeAddress 变化，自动推断呼号
watch(
  () => settings.activeAddress.value,
  () => {
    inferFromCallsign()
  },
  { deep: true }
)

// 监听 availableFromCallsigns 变化，自动推断呼号
watch(
  () => availableFromCallsigns.value,
  (newVal) => {
    if (!settings.activeAddress.value?.userInfo?.callsign && newVal.length > 0 && dbLoaded.value) {
      inferFromCallsign()
    }
  }
)

// 音频控制
async function handleToggleAudio() {
  if (!settings.activeCapabilities.value.audioStream) {
    toast.warning(t('settings.fmo.passportUnsupportedAudio'))
    return
  }
  await toggleAudio(settings.fmoAddress.value, settings.protocol.value, settings.audioVolume.value)
  // 同步播放状态到缓存
  settings.setAudioPlaying(isAudioPlaying.value)
  // 如果刚开始播放，确保应用用户设定的音量
  if (isAudioPlaying.value && !isAudioMuted.value) {
    setAudioVolumePlayer(settings.audioVolume.value)
  }
}

// 恢复音频播放状态（页面加载时调用）
async function restoreAudioPlayback() {
  if (!settings.activeCapabilities.value.audioStream) return
  if (settings.audioPlaying.value && settings.fmoAddress.value) {
    await toggleAudio(
      settings.fmoAddress.value,
      settings.protocol.value,
      settings.audioVolume.value
    )
    if (isAudioPlaying.value && !isAudioMuted.value) {
      setAudioVolumePlayer(settings.audioVolume.value)
    }
    // 注册一次性用户交互监听，恢复 AudioContext
    setupAudioContextResume()
  }
}

function setupAudioContextResume() {
  const handler = () => {
    resumeAudio()
    document.removeEventListener('click', handler)
    document.removeEventListener('touchstart', handler)
  }
  document.addEventListener('click', handler, { once: true })
  document.addEventListener('touchstart', handler, { once: true })
}

// 处理音量更新
function handleUpdateAudioVolume(value) {
  settings.setAudioVolume(value)
  // 如果正在播放且未静音，实时应用新音量
  if (isAudioPlaying.value && !isAudioMuted.value) {
    setAudioVolumePlayer(value)
  }
}

// 监听 isAudioPlaying 变化，同步到 settings
watch(isAudioPlaying, (val) => {
  settings.setAudioPlaying(val)
})

// 自动静音：当自己在发言时自动静音（基于 isHost 判断）
watch(
  () => speakingStatus.isHostSpeaking.value,
  (isHost) => {
    if (!isAudioPlaying.value) return
    setAudioHostMuted(isHost)
  }
)

// 同步当前发言人到原生通知栏（仅 Android）
watch(
  [
    () => speakingStatus.currentSpeaker.value,
    () => speakingStatus.currentSpeakerAddress.value,
    isAudioPlaying
  ],
  ([speaker, address, playing]) => {
    if (!playing) return
    updateSpeakerInfo(speaker || '', address || '')
  }
)

// 获取同步地址列表的函数（用于定时同步）
function getSyncAddresses() {
  if (settings.multiSelectMode.value && settings.selectedAddressIds.value.length > 0) {
    return settings.addressList.value
      .filter((a) => settings.selectedAddressIds.value.includes(a.id))
      .map((a) => ({
        id: a.id,
        host: a.host,
        protocol: a.protocol,
        sourceType: a.sourceType || 'fmo'
      }))
  }
  // 单选模式：使用真实地址 ID，与连接池和呼号缓存保持一致
  if (settings.fmoAddress.value) {
    return [
      {
        id: settings.activeAddressId.value || 'single',
        host: settings.fmoAddress.value,
        protocol: settings.protocol.value,
        sourceType: settings.activeSourceType.value
      }
    ]
  }
  return []
}

// 连接 events WebSocket（根据当前模式）
function connectEventsWebSocket() {
  const hasSavedAddress = settings.addressList.value.length > 0
  if (!hasSavedAddress) return

  if (settings.multiSelectMode.value && settings.selectedAddressIds.value.length > 0) {
    // 多选模式：连接所有选中地址的 events
    const selectedAddresses = settings.addressList.value
      .filter((a) => settings.selectedAddressIds.value.includes(a.id))
      .map((a) => ({
        id: a.id,
        host: a.host,
        protocol: a.protocol,
        sourceType: a.sourceType || 'fmo'
      }))
    speakingStatus.connectMultipleEventWs(selectedAddresses, settings.activeAddressId.value)
  } else {
    // 单选模式：使用真实地址 ID，直接复用 engine 连接池里的已有客户端
    speakingStatus.connectEventWs(
      settings.fmoAddress.value,
      settings.protocol.value,
      settings.activeAddressId.value || 'single',
      settings.activeSourceType.value
    )
  }
}

// 安卓硬件返回键处理：优先关闭弹框 → 首页直接询问退出 → 路由回退 → 询问退出
let backButtonListener = null
let exitConfirming = false

// ---- 浏览器返回键拦截（popstate）----
// 通过全局弹框注册表统一管理，所有弹框组件各自注册
// 注册 MainLayout 的 4 个弹框
useModalBackHandler([
  showSpeakingHistory,
  showStationList,
  showQuickNav,
  () => callsignRecords.showCallsignModal.value
])

// 在 setup 中立即注册 MainLayout 的弹框（返回 unregister 函数在组件卸载时调用）
const _unregCallsignRecords = registerModal(
  () => callsignRecords.showCallsignModal.value,
  () => callsignRecords.closeCallsignModal(),
  10
)
const _unregStationList = registerModal(
  () => showStationList.value,
  () => {
    showStationList.value = false
  },
  50
)
const _unregQuickNav = registerModal(
  () => showQuickNav.value,
  () => {
    showQuickNav.value = false
  },
  60
)
const _unregSpeakingHistory = registerModal(
  () => showSpeakingHistory.value,
  () => {
    showSpeakingHistory.value = false
  },
  70
)

onUnmounted(() => {
  _unsubPassportQsoStamps()
  clearPassportStampRefreshTimers()
  clearStationSwitchRefreshTimer()
  clearStationImportCloseSchedule()
  _unregCallsignRecords()
  _unregStationList()
  _unregQuickNav()
  _unregSpeakingHistory()
})

async function handleHardwareBack({ canGoBack }) {
  // 1) 优先关闭已打开的 modal（通过全局注册表关闭最顶层弹框）
  if (countOpenModals() > 0) {
    closeTopModal()
    return
  }

  if (isDashboardFullscreen.value) {
    isDashboardFullscreen.value = false
    return
  }

  // 2) 在默认首页时，忽略历史记录栈，直接询问退出（防止退回到之前的页面）
  if (route.path === getDefaultHomePath()) {
    if (exitConfirming) return
    exitConfirming = true
    try {
      const confirmed = await confirmDialog.show(t('common.app.confirmExit'))
      if (confirmed) {
        await exitNativeApp()
      }
    } finally {
      exitConfirming = false
    }
    return
  }

  // 3) 可返回则交给 Vue Router（popstate 也会被各页面自有逻辑处理，例如 MessageView 详情）
  if (canGoBack) {
    router.back()
    return
  }

  // 4) 根路由且无其他可回退状态 → 确认退出
  if (exitConfirming) return
  exitConfirming = true
  try {
    const confirmed = await confirmDialog.show(t('common.app.confirmExit'))
    if (confirmed) {
      await exitNativeApp()
    }
  } finally {
    exitConfirming = false
  }
}

async function handleStationRefresh() {
  if (stationBusy.value) return
  const primaryId = speakingStatus.primaryAddressId.value
  if (!primaryId) return

  stationBusy.value = true
  try {
    // 手动刷新，仅拉取一次，不进行 5s 重试循环
    await speakingStatus.getServerInfo(primaryId, true, false)
    toast.success(t('common.app.stationRefreshed'))
  } catch (err) {
    console.error('刷新信道信息失败:', err)
    toast.error(
      err?.message
        ? `${t('realtime.station.refreshInfoFailed')}: ${err.message}`
        : t('realtime.station.refreshInfoFailed')
    )
  } finally {
    stationBusy.value = false
  }
}

// 生命周期
onMounted(async () => {
  // 注册安卓硬件返回键监听（仅原生平台）
  if (isAndroidNativeRuntimeAvailable()) {
    try {
      backButtonListener = await addHardwareBackListener(handleHardwareBack)
    } catch (err) {
      console.error('注册返回键监听失败:', err)
    }
  }

  const restored = await tryRestoreDirectory()
  if (restored) {
    // 根据当前路由设置查询类型
    const queryType = routeToQueryType[route.name] || 'all'
    dataQuery.currentQueryType.value = queryType
    executeQuery()
    // 数据库加载后执行呼号自动推断
    inferFromCallsign()
  }

  const hasSavedAddress = await settings.initFmoAddress()
  if (hasSavedAddress) {
    // 根据模式连接 events
    connectEventsWebSocket()

    // 注册消息事件回调，让 speakingStatus 的 events 连接转发消息摘要
    speakingStatus.setOnMessageCallback((data) => {
      messageService.handleNewMessageSummary(data)
    })
    // 按需获取消息列表（仅支持消息能力的设备，如 FMO）
    if (settings.activeCapabilities.value.messaging) {
      messageService.getList(settings.fmoAddress.value, settings.protocol.value, 0).catch((err) => {
        console.error('获取消息列表失败:', err)
      })
    }
  }

  // 定时同步：使用 getAddresses 函数模式
  fmoSync.startAutoSyncTask(getSyncAddresses)

  // 恢复音频播放状态（地址初始化完成后）
  restoreAudioPlayback()
})

onUnmounted(() => {
  if (scrollTimer) clearTimeout(scrollTimer)

  // 移除返回键监听
  if (backButtonListener) {
    try {
      backButtonListener.remove()
    } catch (err) {
      console.error('移除返回键监听失败:', err)
    }
    backButtonListener = null
  }

  fmoSync.stopAutoSyncTask()
  _syncStore.teardown()
  speakingStatus.disconnectAllEventWs()
  messageService.disconnect()
})

// 提供共享状态给子组件
provide('dbLoaded', dbLoaded)
provide('selectedFromCallsign', selectedFromCallsign)
provide('executeQuery', executeQuery)
provide('fmoAddress', settings.fmoAddress)
provide('protocol', settings.protocol)
</script>

<style scoped>
.container {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.container.dashboard-fullscreen {
  max-width: none;
}

.container.dashboard-fullscreen .content-area {
  padding-top: 0.5rem;
}

/* 底部导航栏（手机端） */
.mobile-nav {
  display: none;
  flex-shrink: 0;
  background: var(--bg-header);
  border-top: 1px solid var(--border-light);
  padding: 0.25rem 0;
  padding-bottom: calc(0.25rem + var(--safe-inset-bottom, env(safe-area-inset-bottom, 0px)));
  justify-content: space-around;
  z-index: 200;
}

.mobile-nav .nav-tab {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  border-radius: 0;
  padding: 0.55rem 1.1rem;
  font-size: 1rem;
  color: var(--text-tertiary);
  cursor: pointer;
  transition: color 0.2s;
  font-family: inherit;
  text-decoration: none;
}

@media (hover: hover) and (pointer: fine) {
  .mobile-nav .nav-tab:hover:not(.disabled) {
    background: none;
  }
}

.mobile-nav .nav-tab.router-link-active {
  color: var(--component-mobile-nav-active-text);
}

.mobile-nav .nav-tab.disabled {
  color: var(--text-disabled);
  cursor: not-allowed;
  pointer-events: none;
}

.nav-icon {
  color: currentColor;
}

.nav-label {
  font-size: 0.7rem;
  line-height: 1;
}

.hidden-input {
  display: none;
}

.content-area {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  position: relative;
  will-change: transform;
}

/* 下拉松手后的回弹动画 */
.content-area.pull-snapping {
  transition: transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);
}

.back-to-top-btn {
  display: none;
}

@media (max-width: 900px) {
  .mobile-nav {
    display: flex;
  }

  .mobile-unread-badge {
    position: absolute;
    top: 0.45rem;
    right: calc(50% - 1rem);
    width: 7px;
    height: 7px;
    background: var(--brand-danger-strong);
    border-radius: 50%;
    border: 1.5px solid var(--bg-header, var(--bg-page));
  }
}

@media (max-width: 760px) {
  .content-area {
    padding: 0 0.5rem 0.5rem;
    overflow-y: auto;
    min-height: 0;
  }

  .back-to-top-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    right: 1rem;
    bottom: calc(60px + var(--safe-inset-bottom, env(safe-area-inset-bottom, 0px)) + 0.75rem);
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--bg-header);
    border: 1px solid var(--border-primary);
    box-shadow: 0 2px 8px var(--shadow-card);
    color: var(--text-secondary);
    cursor: pointer;
    z-index: 190;
    padding: 0;
  }

  .back-to-top-btn svg {
    width: 20px;
    height: 20px;
  }

  .back-to-top-btn:focus {
    outline: none;
  }
}

/* 回到顶部按钮淡入淡出 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 下拉刷新指示器（在 content-area 上方） */
.pull-refresh-indicator {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  overflow: hidden;
  background: var(--bg-page);
  color: var(--text-tertiary);
  font-size: 0.85rem;
  user-select: none;
  -webkit-user-select: none;
}

.refresh-icon {
  display: inline-block;
  font-size: 1.3rem;
  line-height: 1;
  transition: transform 0.2s ease-out;
}

.refresh-icon.spinning {
  animation: pull-spin 0.8s linear infinite;
}

.refresh-text {
  white-space: nowrap;
}

@keyframes pull-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.station-import-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
}

.station-import-status {
  position: relative;
  width: min(300px, calc(100vw - 3rem));
  min-height: 190px;
  padding: 1.75rem 1.5rem;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px solid var(--alpha-white-30);
  box-shadow:
    0 12px 32px var(--alpha-black-15),
    inset 0 1px 0 var(--alpha-white-30);
  -webkit-backdrop-filter: blur(6px) saturate(115%);
  backdrop-filter: blur(6px) saturate(115%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.station-import-close-control {
  position: absolute;
  top: 0.7rem;
  right: 0.7rem;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--text-tertiary);
  font-size: 0.75rem;
  line-height: 1.1rem;
  white-space: nowrap;
}

.station-import-close-control button {
  height: 1.1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  font-size: inherit;
  font-weight: 400;
  line-height: 1.1rem;
  -webkit-appearance: none;
  appearance: none;
}

@media (hover: hover) and (pointer: fine) {
  .station-import-close-control button:hover {
    color: var(--text-primary);
  }
}

.station-import-spinner {
  width: 34px;
  height: 34px;
  border: 3px solid var(--border-light);
  border-top-color: var(--component-station-item-active-border);
  border-radius: 50%;
  animation: station-import-spin 0.8s linear infinite;
}

.station-import-failed-icon {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--color-danger);
  color: white;
  font-weight: 700;
  font-size: 1.25rem;
}

.station-import-status h3 {
  margin: 1rem 0 0.45rem;
  color: var(--text-primary);
  font-size: 1.05rem;
}

.station-import-error {
  margin: 0;
  color: var(--color-danger);
  font-size: 0.88rem;
  line-height: 1.5;
}

@keyframes station-import-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-color-scheme: light) {
  .station-import-status {
    border-color: var(--alpha-black-15);
    box-shadow:
      0 12px 32px var(--alpha-black-15),
      inset 0 1px 0 var(--alpha-white-35);
  }
}
</style>
