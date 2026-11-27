<template>
  <div class="container" :class="{ 'dashboard-fullscreen': isDashboardFullscreen }">
    <AppHeader
      v-show="!isDashboardFullscreen"
      :today-logs="stats?.todayCount ?? 0"
      :total-logs="stats?.totalCount ?? 0"
      :unique-callsigns="stats?.uniqueCallsigns ?? 0"
      :has-unread-messages="hasUnreadMessages"
      :current-station-name="currentStationName"
      @open-nav-menu="showQuickNav = true"
      @open-channel-list="showStationModal = true"
    />

    <SpeakingBar
      v-show="!isDashboardFullscreen"
      :visible="showSpeakingBar"
      :current-speaker="currentPrimarySpeaking"
      :speaker-address="speakingAddress"
      :is-self-speaking="isSelfSpeaking"
      :is-today-contacted="isTodayContacted"
      :contact-count="speakerContactCount"
      :is-audio-playing="isAudioPlaying"
      :is-audio-muted="muted"
      @click="showSpeakingHistory = true"
      @toggle-audio="togglePlay"
    />

    <MigrationBanner v-show="!isDashboardFullscreen" />

    <div ref="contentAreaRef" class="content-area" @scroll.passive="handleScroll">
      <router-view
        @toggle-dashboard-fullscreen="isDashboardFullscreen = !isDashboardFullscreen"
        @open-channel-list="showStationModal = true"
      />
    </div>

    <transition name="fade">
      <button v-show="showBackToTop" type="button" class="back-to-top-btn" @click="scrollToTop">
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

    <MobileBottomNav v-show="!isDashboardFullscreen" :has-unread-messages="hasUnreadMessages" />

    <QuickNavDrawer :visible="showQuickNav" @close="showQuickNav = false" />
    <StationListModal
      :visible="showStationModal"
      :current-station-uid="currentStationUid"
      @close="showStationModal = false"
      @switched="onStationSwitched"
    />
    <SpeakingHistoryModal
      :visible="showSpeakingHistory"
      :items="primaryHistory"
      @close="showSpeakingHistory = false"
      @select-callsign="openCallsignHistory"
    />
    <CallsignHistoryDialog
      :visible="Boolean(selectedCallsign)"
      :callsign="selectedCallsign"
      @close="selectedCallsign = ''"
    />
    <ToastHost />
    <ConfirmHost />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { FmoSourceClient, FmoStationControl } from '@fmologs/adapter-fmo'
import {
  extractSourceCallsign,
  useBridge,
  useQsoStats,
  useRealtimeSpeaking,
  useSources
} from '@/bridge'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { useNavigation } from '@/router/navRegistry'
import { resolveGridAddress } from '@/services/gridService'
import { applyActiveTheme } from '@/styles/themeManager'
import { ConfirmHost, ToastHost } from '@/ui/primitives'
import { CallsignHistoryDialog } from '@/ui/qso'
import { SpeakingBar, SpeakingHistoryModal, StationListModal } from '@/ui/source'
import AppHeader from './AppHeader.vue'
import MigrationBanner from './MigrationBanner.vue'
import MobileBottomNav from './MobileBottomNav.vue'
import QuickNavDrawer from './QuickNavDrawer.vue'

const bridge = useBridge()
const { primarySource, connectionStates } = useSources()
const { stats, refresh: refreshStats } = useQsoStats()
const { currentPrimarySpeaking, primaryHistory } = useRealtimeSpeaking()
const { playState, muted, loadPreferences, togglePlay } = useAudioPlayer()
const { loadNavigation } = useNavigation()

const contentAreaRef = ref<HTMLElement | null>(null)
const showBackToTop = ref(false)
const showQuickNav = ref(false)
const showStationModal = ref(false)
const showSpeakingHistory = ref(false)
const selectedCallsign = ref('')
const isDashboardFullscreen = ref(false)
const hasUnreadMessages = ref(false)
const currentStationName = ref('')
const currentStationUid = ref<string | number>('')
const speakingAddress = ref('')

const isAudioPlaying = computed(
  () => playState.value === 'playing' || playState.value === 'connecting'
)

const showSpeakingBar = computed(() => {
  const src = primarySource.value
  if (!src || src.type !== 'fmo') return false
  const status = connectionStates[src.id]?.status
  return (
    status === 'connected' ||
    Boolean(currentPrimarySpeaking.value) ||
    primaryHistory.value.length > 0
  )
})

const primaryCallsign = computed(() =>
  primarySource.value ? extractSourceCallsign(primarySource.value) || '' : ''
)

const isSelfSpeaking = computed(() => {
  const cs = currentPrimarySpeaking.value?.callsign
  return Boolean(cs && primaryCallsign.value && cs === primaryCallsign.value)
})

const speakerContactCount = computed(() => {
  const cs = currentPrimarySpeaking.value?.callsign
  if (!cs || !stats.value) return 0
  const friend = stats.value.oldFriends.find((f) => f.callsign === cs)
  if (friend) return friend.count
  const top = stats.value.top20.find((t) => t.callsign === cs)
  return top ? top.count : 0
})

const isTodayContacted = computed(() => {
  const cs = currentPrimarySpeaking.value?.callsign
  if (!cs || !stats.value) return false
  const friend = stats.value.oldFriends.find((f) => f.callsign === cs)
  return Boolean(friend && friend.todayCount > 0)
})

function handleScroll() {
  const el = contentAreaRef.value
  if (!el) return
  showBackToTop.value = el.scrollTop > 300
}

function scrollToTop() {
  const el = contentAreaRef.value
  if (el) {
    el.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

function openCallsignHistory(cs: string) {
  showSpeakingHistory.value = false
  selectedCallsign.value = cs
}

function onStationSwitched(name: string, uid: string | number) {
  currentStationName.value = name
  currentStationUid.value = uid
}

async function fetchCurrentStation() {
  const id = primarySource.value?.id
  if (!id) {
    currentStationName.value = ''
    currentStationUid.value = ''
    return
  }
  const client = bridge.engine.connections.getClient(id)
  if (!(client instanceof FmoSourceClient)) return
  try {
    const ctrl = new FmoStationControl(client)
    const cur = await ctrl.getCurrentStation()
    if (cur) {
      currentStationName.value = cur.name || ''
      currentStationUid.value = cur.uid ?? ''
    }
  } catch {
    /* ignore */
  }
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
  () => primarySource.value?.id,
  () => {
    if (bridge.initialized.value) void fetchCurrentStation()
  }
)

let unsubStation: (() => void) | null = null
let unsubMsg: (() => void) | null = null

onMounted(async () => {
  unsubStation = bridge.engine.events.on('realtime:station', (ev) => {
    if (ev.sourceId === primarySource.value?.id) {
      if (ev.name) currentStationName.value = ev.name
      if (ev.uid !== undefined) currentStationUid.value = ev.uid
    }
  })
  unsubMsg = bridge.engine.events.on('realtime:messageSummary', (ev) => {
    if (ev.sourceId === primarySource.value?.id) {
      if (typeof ev.unreadCount === 'number') {
        hasUnreadMessages.value = ev.unreadCount > 0
      } else if (ev.isRead === false) {
        hasUnreadMessages.value = true
      }
    }
  })

  try {
    await bridge.init()
    await loadNavigation()
    await loadPreferences()
    const [themes, activeThemeId] = await Promise.all([
      bridge.appData.theme.listThemes(),
      bridge.appData.theme.getActiveThemeId()
    ])
    applyActiveTheme(themes, activeThemeId)
    await Promise.all([refreshStats(), fetchCurrentStation()])
  } catch {
    /* MigrationBanner shows init error */
  }
})

onUnmounted(() => {
  if (unsubStation) unsubStation()
  if (unsubMsg) unsubMsg()
})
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

.content-area {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  position: relative;
}

.back-to-top-btn {
  display: none;
}

@media (max-width: 760px) {
  .content-area {
    padding: 0.5rem 0.5rem 0.75rem;
    overflow-y: auto;
    min-height: 0;
  }

  .back-to-top-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    right: 1rem;
    bottom: calc(60px + var(--safe-inset-bottom, 0px) + 0.75rem);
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
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
