<template>
  <div class="about-view">
    <h2 class="page-title">{{ t('misc.about.title') }}</h2>

    <div class="about-card fmo-card">
      <div class="app-header-row">
        <div class="app-name">{{ t('common.appName') }}</div>
        <span class="version-pill">v{{ version }}</span>
      </div>
      <div class="meta-row">
        <span>{{ t('misc.about.version') }}:</span>
        <strong>{{ version }}</strong>
      </div>

      <div v-if="canCheckUpdate" class="update-box">
        <button
          type="button"
          class="fmo-btn fmo-btn-primary"
          :disabled="checking"
          @click="handleCheckUpdate"
        >
          {{ checking ? t('common.status.loading') : t('misc.about.checkUpdate') }}
        </button>
        <p v-if="updateMessage" class="update-msg">{{ updateMessage }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { aboutConfig } from 'virtual:about-config'
import { t } from '@/i18n'
import { getPlatform } from '@/platform'

const version = ref('2.0.0')
const sponsorsCount = computed(() => aboutConfig?.sponsors?.length ?? 0)
const canCheckUpdate = computed(() => getPlatform().updater.isNativeSupported)
const checking = ref(false)
const updateMessage = ref('')

async function handleCheckUpdate() {
  checking.value = true
  updateMessage.value = ''
  try {
    const info = await getPlatform().updater.getCurrentVersion()
    version.value = info.versionName || version.value
    updateMessage.value = t('misc.about.upToDate')
  } catch (err) {
    updateMessage.value = err instanceof Error ? err.message : String(err)
  } finally {
    checking.value = false
  }
}

onMounted(async () => {
  void sponsorsCount.value
  try {
    const info = await getPlatform().updater.getCurrentVersion()
    if (info?.versionName) version.value = info.versionName
  } catch {
    /* ignore */
  }
})
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.about-card {
  padding: 20px;
}

.app-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.app-name {
  font-size: 1.2rem;
  font-weight: 700;
}

.version-pill {
  padding: 2px 10px;
  border-radius: 999px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.8rem;
  background: var(--theme-surface-accent-soft);
  color: var(--theme-accent-primary);
}

.meta-row {
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.update-box {
  margin-top: 16px;
}

.update-msg {
  margin-top: 8px;
  font-size: 0.85rem;
  color: var(--text-secondary);
}
</style>
