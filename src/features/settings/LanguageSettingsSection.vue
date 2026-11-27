<template>
  <section class="settings-section fmo-card">
    <h3 class="section-title">{{ t('settings.sections.language') }}</h3>
    <div class="lang-row">
      <label class="lang-label">{{ t('settings.language.label') }}</label>
      <div class="lang-options">
        <button
          v-for="opt in options"
          :key="opt.value"
          type="button"
          class="fmo-btn fmo-btn-sm lang-btn"
          :class="{ 'fmo-btn-primary': preference === opt.value }"
          @click="handleChange(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useLocale } from '@/bridge'
import { t, type LocalePreference } from '@/i18n'

const { preference, setLocale } = useLocale()

const options: Array<{ value: LocalePreference; labelKey: string }> = [
  { value: 'auto', labelKey: 'settings.language.auto' },
  { value: 'zh-CN', labelKey: 'settings.language.zhCN' },
  { value: 'en-US', labelKey: 'settings.language.enUS' }
]

async function handleChange(next: LocalePreference) {
  await setLocale(next)
}
</script>

<style scoped>
.settings-section {
  padding: 16px;
  margin-bottom: 14px;
}

.section-title {
  margin: 0 0 10px 0;
  font-size: 1rem;
  font-weight: 600;
}

.lang-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
}

.lang-label {
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.lang-options {
  display: flex;
  flex-wrap: wrap;
}

.lang-btn {
  margin-left: 6px;
  margin-top: 4px;
}
</style>
