<template>
  <div class="about-view">
    <h1 class="page-title">{{ t('misc.about.title') }}</h1>
    <div class="about-header fmo-card">
      <div class="about-left">
        <img src="/vite.svg" alt="FmoLogs" class="about-logo" />
        <div class="about-title">FmoLogs</div>
        <div class="about-version">v{{ version }}</div>
      </div>
      <div class="about-description">
        <p>{{ t('common.appName') }} — v{{ version }}</p>
        <p class="about-links-text">
          <a
            href="https://github.com/dingle1122/FmoLogs"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-link"
          >
            GitHub
          </a>
          &nbsp;&middot;&nbsp;
          <a
            href="https://github.com/dingle1122/FmoLogs/issues"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-link"
          >
            Issues
          </a>
        </p>
        <div v-if="canCheckUpdate" class="update-box">
          <button
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-primary"
            :disabled="checking"
            @click="handleCheckUpdate"
          >
            {{ checking ? t('common.status.loading') : t('misc.about.checkUpdate') }}
          </button>
          <span v-if="updateMessage" class="update-msg">{{ updateMessage }}</span>
        </div>
      </div>
    </div>

    <div v-if="thanksList.length > 0" class="about-block fmo-card">
      <div class="block-title">Thanks</div>
      <div v-for="person in thanksList" :key="person.name" class="thanks-item">
        <strong>{{ person.name }}</strong> - {{ person.contribution }}
      </div>
    </div>

    <div v-if="sponsorList.length > 0" class="about-block fmo-card">
      <div class="block-title">Sponsors</div>
      <div class="sponsors-list">
        <span v-for="sponsor in sponsorList" :key="sponsor" class="sponsor-tag">{{ sponsor }}</span>
      </div>
    </div>

    <div v-if="coffeeList.length > 0" class="about-block fmo-card">
      <button type="button" class="fmo-btn fmo-btn-sm" @click="showCoffee = !showCoffee">
        Coffee
      </button>
      <div v-if="showCoffee" class="coffee-list">
        <div v-for="(item, idx) in coffeeList" :key="idx" class="coffee-item">
          <img :src="item.url" :alt="item.label" class="coffee-qrcode" />
          <span class="coffee-label">{{ item.label }}</span>
        </div>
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
const thanksList = computed(() => aboutConfig?.thanks ?? [])
const sponsorList = computed(() => aboutConfig?.sponsors ?? [])
const coffeeList = computed(() => aboutConfig?.coffee ?? [])
const showCoffee = ref(false)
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
  try {
    const info = await getPlatform().updater.getCurrentVersion()
    if (info?.versionName) version.value = info.versionName
  } catch {
    /* ignore */
  }
})
</script>

<style scoped>
.about-view {
  max-width: 780px;
  margin: 0 auto;
  width: 100%;
}

.page-title {
  margin: 0 0 1rem 0;
  font-size: 1.35rem;
  font-weight: 600;
}

.about-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  padding: 1.5rem;
  margin-bottom: 1rem;
}

.about-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 150px;
  margin-right: 1.5rem;
}

.about-logo {
  width: 64px;
  height: 64px;
  margin-bottom: 0.5rem;
}

.about-title {
  font-size: 1.25rem;
  font-weight: 700;
}

.about-version {
  margin-top: 4px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.82rem;
  color: var(--theme-accent-primary);
}

.about-description {
  flex: 1 1 260px;
  font-size: 0.92rem;
  color: var(--text-secondary);
}

.about-links-text {
  margin-top: 0.5rem;
}

.update-box {
  margin-top: 0.75rem;
  display: flex;
  align-items: center;
}

.update-msg {
  margin-left: 10px;
  font-size: 0.84rem;
}

.about-block {
  padding: 1.1rem 1.25rem;
  margin-bottom: 1rem;
}

.block-title {
  font-weight: 600;
  margin-bottom: 0.65rem;
}

.thanks-item {
  font-size: 0.88rem;
  margin-bottom: 4px;
  color: var(--text-secondary);
}

.sponsors-list {
  display: flex;
  flex-wrap: wrap;
  margin: -3px;
}

.sponsor-tag {
  margin: 3px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.82rem;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
}

.coffee-list {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
}

.coffee-item {
  margin-right: 16px;
  text-align: center;
}

.coffee-qrcode {
  width: 140px;
  height: 140px;
  object-fit: contain;
  display: block;
  border-radius: 8px;
}

.coffee-label {
  font-size: 0.82rem;
  color: var(--text-secondary);
}
</style>
