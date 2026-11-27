<template>
  <div class="settings-view">
    <h2 class="page-title">{{ t('settings.title') }}</h2>

    <SourcesSettingsSection />

    <section class="settings-section fmo-card">
      <h3 class="section-title">{{ t('realtime.audio.volume') }} ({{ volume }}%)</h3>
      <input
        type="range"
        min="0"
        max="200"
        :value="volume"
        class="volume-slider"
        @input="setVolume(Number(($event.target as HTMLInputElement).value))"
      />
    </section>

    <section class="settings-section fmo-card">
      <h3 class="section-title">{{ t('settings.sections.data') }}</h3>
      <div class="data-actions">
        <button
          type="button"
          class="fmo-btn fmo-btn-sm data-btn"
          :disabled="syncing"
          @click="handleSync(false)"
        >
          {{ t('common.actions.sync') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-sm data-btn"
          :disabled="syncing"
          @click="handleSync(true)"
        >
          Full {{ t('common.actions.sync') }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="handleExport('adif')">
          {{ t('logs.export.adif') }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="handleExport('fmo-db')">
          {{ t('logs.export.fmoDb') }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="handleExport('fmo-zip')">
          {{ t('logs.export.fmoZip') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-sm fmo-btn-danger data-btn"
          @click="handleClearAll"
        >
          {{ t('common.actions.clear') }}
        </button>
      </div>
    </section>

    <LanguageSettingsSection />
    <NavigationSettingsSection />

    <section class="settings-section fmo-card">
      <div class="section-head">
        <h3 class="section-title">{{ t('settings.sections.theme') }}</h3>
        <router-link to="/themes" class="fmo-btn fmo-btn-sm">
          {{ t('nav.theme') }} &rarr;
        </router-link>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useBridge, useSources, useSync } from '@/bridge'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { useConfirm, useToast } from '@/ui/primitives'
import LanguageSettingsSection from './LanguageSettingsSection.vue'
import NavigationSettingsSection from './NavigationSettingsSection.vue'
import SourcesSettingsSection from './SourcesSettingsSection.vue'

const bridge = useBridge()
const { viewScope } = useSources()
const { syncing, syncSelectedSources } = useSync()
const { volume, loadPreferences, setVolume } = useAudioPlayer()
const toast = useToast()
const { confirm } = useConfirm()

async function handleSync(fullSync: boolean) {
  try {
    await syncSelectedSources(fullSync)
    toast.success(t('common.actions.sync'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleExport(exporterId: 'adif' | 'fmo-db' | 'fmo-zip') {
  try {
    const callsigns = viewScope.activeQueryCallsigns.value
    const res = await bridge.engine.exportService.run(exporterId, {
      fromCallsigns: callsigns.length > 0 ? callsigns : undefined
    })
    const ext = res.extension.startsWith('.') ? res.extension : `.${res.extension}`
    const filename = `fmologs-${Date.now()}${ext}`
    await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)
    toast.success(`${filename} (${res.recordCount})`)
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleClearAll() {
  const ok = await confirm({
    title: t('common.actions.clear'),
    message: t('settings.sections.data'),
    danger: true
  })
  if (!ok) return
  try {
    const deleted = await bridge.engine.deleteByFilter({})
    toast.success(`-${deleted}`)
  } catch (err) {
    toast.error(translateError(err))
  }
}

onMounted(async () => {
  await bridge.init()
  await loadPreferences()
})
</script>

<style scoped>
.settings-view {
  max-width: 860px;
  margin: 0 auto;
  width: 100%;
}

.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.settings-section {
  padding: 16px;
  margin-bottom: 14px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-title {
  margin: 0 0 10px 0;
  font-size: 1rem;
  font-weight: 600;
}

.section-head .section-title {
  margin-bottom: 0;
}

.volume-slider {
  width: 100%;
}

.data-actions {
  display: flex;
  flex-wrap: wrap;
  margin: -3px;
}

.data-btn {
  margin: 3px;
}
</style>
