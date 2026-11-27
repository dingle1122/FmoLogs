<template>
  <div class="app-shell">
    <AppHeader
      @open-quick-nav="showQuickNav = true"
      @open-speaking-history="showSpeakingHistory = true"
    />
    <MigrationBanner />

    <main class="content-area">
      <router-view />
    </main>

    <MobileBottomNav />

    <QuickNavDrawer :visible="showQuickNav" @close="showQuickNav = false" />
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
import { onMounted, ref } from 'vue'
import { useBridge, useRealtimeSpeaking } from '@/bridge'
import { useNavigation } from '@/router/navRegistry'
import { applyActiveTheme } from '@/styles/themeManager'
import { ConfirmHost, ToastHost } from '@/ui/primitives'
import { CallsignHistoryDialog } from '@/ui/qso'
import { SpeakingHistoryModal } from '@/ui/source'
import AppHeader from './AppHeader.vue'
import MigrationBanner from './MigrationBanner.vue'
import MobileBottomNav from './MobileBottomNav.vue'
import QuickNavDrawer from './QuickNavDrawer.vue'

const bridge = useBridge()
const { primaryHistory } = useRealtimeSpeaking()
const { loadNavigation } = useNavigation()

const showQuickNav = ref(false)
const showSpeakingHistory = ref(false)
const selectedCallsign = ref('')

function openCallsignHistory(cs: string) {
  showSpeakingHistory.value = false
  selectedCallsign.value = cs
}

onMounted(async () => {
  try {
    await bridge.init()
    await loadNavigation()
    const [themes, activeThemeId] = await Promise.all([
      bridge.appData.theme.listThemes(),
      bridge.appData.theme.getActiveThemeId()
    ])
    applyActiveTheme(themes, activeThemeId)
  } catch {
    // MigrationBanner displays migration errors if init fails
  }
})
</script>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: var(--app-height, 100vh);
}

.content-area {
  flex: 1;
  padding: 16px;
}

@media screen and (max-width: 760px) {
  .content-area {
    padding: 12px 12px calc(68px + var(--safe-inset-bottom, 0px));
  }
}
</style>
