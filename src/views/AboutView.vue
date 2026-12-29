<template>
  <div class="about-view">
    <h1 class="page-title">{{ t('misc.about.title') }}</h1>
    <div class="about-header">
      <div class="about-left">
        <img src="/vite.svg" alt="FmoLogs" class="about-logo" />
        <div class="about-title">FmoLogs</div>
        <div class="about-version">{{ appVersion }}</div>
      </div>
      <div class="about-description">
        <p>{{ t('misc.about.desc1') }}</p>
        <p>{{ t('misc.about.desc2') }}</p>
        <p class="about-links-text">
          <a
            href="https://github.com/dingle1122/FmoLogs"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-link"
          >
            {{ t('misc.about.github') }}
          </a>
          ·
          <a
            href="https://github.com/dingle1122/FmoLogs/issues"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-link"
          >
            {{ t('misc.about.issues') }}
          </a>
          <template v-if="showActionButton">
            ·
            <button
              type="button"
              class="inline-link inline-link-btn"
              :disabled="actionButtonDisabled"
              @click="handleActionClick"
            >
              {{ actionButtonText }}
            </button>
          </template>
        </p>
      </div>
    </div>

    <div v-if="showActionButton && isAndroidApp && updateVisible" class="about-update-progress">
      <div class="update-progress-card">
        <div class="update-progress-header">
          <div class="update-progress-title">{{ updateTitle }}</div>
          <div class="update-progress-status">{{ updateStatusText }}</div>
        </div>
        <div class="update-progress-subtitle">{{ updateMessage }}</div>
        <div class="update-progress-bar">
          <div class="update-progress-bar-fill" :style="{ width: `${updatePercent}%` }"></div>
        </div>
        <div class="update-progress-meta">
          <span>{{ updatePercent }}%</span>
          <span>{{ updateBytesText }}</span>
        </div>
      </div>
    </div>

    <div v-if="thanksList.length > 0" class="about-thanks">
      <div class="thanks-title">{{ t('misc.about.thanksTitle') }}</div>
      <div class="thanks-list">
        <div v-for="person in thanksList" :key="person.name" class="thanks-item">
          <strong>{{ person.name }}</strong> - {{ person.contribution }}
        </div>
      </div>
    </div>

    <div v-if="sponsorList.length > 0" class="about-sponsors">
      <div class="sponsors-title">{{ t('misc.about.sponsorsTitle') }}</div>
      <div class="sponsors-list">
        <span v-for="sponsor in sponsorList" :key="sponsor" class="sponsor-tag">{{ sponsor }}</span>
      </div>
    </div>

    <div v-if="coffee.length > 0" class="about-coffee">
      <div class="coffee-toggle" @click="showCoffee = !showCoffee">
        <span>{{ t('misc.about.coffeeTitle') }}</span>
      </div>
      <div v-if="showCoffee" class="coffee-content">
        <p class="coffee-hint">{{ t('misc.about.coffeeHint') }}</p>
        <div class="coffee-qrcode-list">
          <div v-for="(item, index) in coffee" :key="index" class="coffee-item">
            <div class="coffee-qrcode-wrap">
              <img :src="item.url" :alt="item.label" class="coffee-qrcode" />
            </div>
            <span class="coffee-label">{{ item.label }}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="about-footer">
      <p>{{ t('misc.about.footerAuthor') }}</p>
      <p>{{ t('misc.about.footerOpenSource') }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import packageInfo from '../../package.json'
import { aboutConfig } from 'virtual:about-config'
import {
  cancelAndroidUpdate,
  checkForAndroidUpdate,
  downloadLatestAndroidApk,
  getUpdateProgressText,
  hasAndroidUpdateManifest,
  installDownloadedAndroidUpdate,
  isAndroidAppRuntime,
  isUpdateDownloading,
  resetUpdateState,
  updateState
} from '@/features/misc/updateService'

const appVersion = computed(() => `v${packageInfo.version}`)
const sponsorList = aboutConfig.sponsors
const thanksList = aboutConfig.thanks
const coffee = aboutConfig.coffee

const showCoffee = ref(false)
const isAndroidApp = isAndroidAppRuntime()
const showActionButton = hasAndroidUpdateManifest()
const actionBusy = ref(false)

const actionButtonDisabled = computed(() =>
  isAndroidApp ? actionBusy.value && !isUpdateDownloading() : actionBusy.value
)

const actionButtonText = computed(() => {
  if (isAndroidApp) {
    if (isUpdateDownloading()) return t('settings.update.stopUpdate')
    if (updateState.downloadable) return t('settings.update.clickUpdate')
    if (actionBusy.value) return t('settings.update.checking')
    return t('misc.about.checkUpdate')
  }
  return actionBusy.value
    ? t('misc.about.downloadingAndroidApp')
    : t('misc.about.downloadAndroidApp')
})

const updateVisible = computed(() => updateState.visible)
const updateTitle = computed(() => updateState.title || t('settings.update.defaultTitle'))
const updateMessage = computed(() => updateState.message || '')
const updatePercent = computed(() => updateState.percent || 0)
const updateStatusText = computed(() => {
  if (updateState.status === 'web-download') return t('settings.update.statusWebDownload')
  if (updateState.downloadable) return t('settings.update.statusDownloaded')
  if (updateState.phase === 'downloaded') return t('settings.update.statusDownloaded')
  if (updateState.phase === 'installing') return t('settings.update.statusInstalling')
  if (updateState.phase === 'downloading') return t('settings.update.statusDownloading')
  return t('settings.update.statusPending')
})
const updateBytesText = computed(() => getUpdateProgressText())

async function handleActionClick() {
  if (isAndroidApp) {
    if (isUpdateDownloading()) {
      await cancelAndroidUpdate()
      actionBusy.value = false
      return
    }
    if (updateState.downloadable) {
      await installDownloadedAndroidUpdate()
      return
    }
    if (actionBusy.value) return
    actionBusy.value = true
    try {
      resetUpdateState()
      await checkForAndroidUpdate()
    } finally {
      actionBusy.value = false
    }
    return
  }

  if (actionBusy.value) return
  actionBusy.value = true
  try {
    await downloadLatestAndroidApk()
  } finally {
    actionBusy.value = false
  }
}
</script>

<style scoped>
.about-view {
  flex: 0 0 auto;
  width: 100%;
  box-sizing: border-box;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.page-title {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--text-primary);
  text-align: center;
  margin: 0 0 1.5rem;
}

.about-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 1.5rem;
  margin-bottom: 1.25rem;
  width: 100%;
  max-width: 500px;
}

.about-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
}

.about-logo {
  width: 64px;
  height: 64px;
}

.about-title {
  font-size: 1.3rem;
  font-weight: 700;
  color: var(--text-primary);
  text-align: center;
}

.about-version {
  font-size: 0.75rem;
  color: var(--text-tertiary);
  font-family: var(--font-mono);
  background: var(--bg-input);
  padding: 0.15rem 0.5rem;
  border-radius: 12px;
}

.about-description {
  flex: 1;
  font-size: 0.9rem;
  color: var(--text-secondary);
  line-height: 1.6;
  text-align: left;
}

.about-description p {
  margin: 0 0 0.6rem 0;
}

.about-description p:last-child {
  margin-bottom: 0;
}

.about-links-text {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-light);
}

.inline-link {
  color: var(--color-primary);
  text-decoration: none;
  transition: all 0.2s;
  font-weight: 500;
}

@media (hover: hover) and (pointer: fine) {
  .inline-link:hover {
    color: var(--color-primary-hover);
    text-decoration: underline;
  }
}

.inline-link-btn {
  display: inline;
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 0;
  background-color: var(--color-transparent);
  font-size: inherit;
  font-family: inherit;
  line-height: inherit;
  cursor: pointer;
  vertical-align: baseline;
}

@media (hover: hover) and (pointer: fine) {
  .inline-link-btn:not(:disabled):hover {
    background-color: var(--color-transparent);
    border: none;
    color: var(--color-primary-hover);
    text-decoration: underline;
  }

  .inline-link-btn:disabled:hover {
    background-color: var(--color-transparent);
    border: none;
    color: var(--color-primary);
    text-decoration: none;
  }
}

.inline-link-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.about-update-progress {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: 500px;
  margin-bottom: 1.25rem;
}

.update-progress-card {
  width: 100%;
  box-sizing: border-box;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--border-primary);
  background: var(--bg-container);
}

.update-progress-header {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: center;
}

.update-progress-title {
  font-weight: 600;
  color: var(--text-primary);
}

.update-progress-status {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.update-progress-subtitle {
  margin-top: 0.35rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.update-progress-bar {
  margin-top: 0.75rem;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: var(--border-light);
  overflow: hidden;
}

.update-progress-bar-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-primary), var(--color-primary-hover));
  transition: width 0.2s ease;
}

.update-progress-meta {
  margin-top: 0.45rem;
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.about-thanks {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: 500px;
  margin-bottom: 1.25rem;
  background: var(--bg-table-header);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  padding: 1rem 1.25rem;
}

.thanks-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 1.2rem;
  text-align: center;
}

.thanks-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.thanks-item {
  font-size: 0.85rem;
  line-height: 1.6;
  color: var(--text-secondary);
  margin-bottom: 0.3rem;
}

.thanks-item:last-child {
  margin-bottom: 0;
}

.about-coffee {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: 500px;
  margin-bottom: 1.25rem;
  background: var(--color-transparent);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  overflow: hidden;
}

.coffee-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.85rem 1.25rem;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
}

.coffee-content {
  padding: 0 1.25rem 1.25rem;
}

.coffee-hint {
  text-align: center;
  font-size: 0.8rem;
  color: var(--text-tertiary);
  margin: 0 0 0.75rem 0;
}

.coffee-qrcode-list {
  display: flex;
  justify-content: center;
  gap: 2rem;
}

.coffee-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.coffee-qrcode-wrap {
  width: 140px;
  height: 140px;
  border-radius: 8px;
  background: var(--color-white);
  padding: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px var(--alpha-black-12);
}

.coffee-qrcode {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.coffee-label {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.about-sponsors {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: 500px;
  margin-bottom: 1.25rem;
  text-align: center;
}

.sponsors-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 0.75rem;
}

.sponsors-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

.sponsor-tag {
  font-size: 0.85rem;
  color: var(--text-secondary);
  background: var(--bg-table-header);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  padding: 0.3rem 0.75rem;
}

.about-footer {
  flex-shrink: 0;
  text-align: center;
  font-size: 0.8rem;
  color: var(--text-tertiary);
  margin-top: auto;
  padding-top: 0.75rem;
}

.about-footer p {
  margin: 0.25rem 0;
}

@media (max-width: 760px) {
  .about-view {
    padding: 0.75rem;
  }

  .page-title {
    margin-bottom: 1rem;
    font-size: 1.25rem;
  }

  .about-header {
    flex-direction: column;
    align-items: stretch;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .about-left {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .about-logo {
    width: 48px;
    height: 48px;
  }

  .about-title {
    font-size: 1.2rem;
  }

  .about-description {
    font-size: 0.85rem;
    line-height: 1.55;
  }

  .about-thanks,
  .about-coffee {
    margin-bottom: 1rem;
    border-radius: 10px;
  }

  .about-update-progress {
    margin-bottom: 1rem;
  }

  .about-thanks {
    padding: 0.85rem;
  }

  .thanks-title {
    margin-bottom: 0.75rem;
  }

  .thanks-item {
    font-size: 0.8rem;
    line-height: 1.5;
  }

  .coffee-content {
    padding: 0 0.75rem 1rem;
  }

  .coffee-qrcode-list {
    flex-wrap: wrap;
    gap: 1rem;
  }

  .coffee-qrcode-wrap {
    width: 112px;
    height: 112px;
  }

  .about-sponsors {
    margin-bottom: 1rem;
  }
}
</style>
