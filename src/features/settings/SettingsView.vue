<template>
  <div class="settings-view">
    <div class="settings-content">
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
        <input
          ref="fileInputRef"
          type="file"
          class="hidden-file-input"
          :accept="importAccept"
          @change="onFileSelected"
        />
        <div class="data-actions">
          <button
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-primary data-btn"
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
          <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="showManualModal = true">
            + {{ t('common.actions.add') }}
          </button>
          <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="triggerImport('adif')">
            {{ t('logs.import.adif') }}
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm data-btn"
            @click="triggerImport('fmo-backup')"
          >
            {{ t('logs.import.fmoBackup') }}
          </button>
          <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="handleExport('adif')">
            {{ t('logs.export.adif') }}
          </button>
          <button type="button" class="fmo-btn fmo-btn-sm data-btn" @click="handleExport('fmo-db')">
            {{ t('logs.export.fmoDb') }}
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm data-btn"
            @click="handleExport('fmo-zip')"
          >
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

    <ManualQsoModal
      :visible="showManualModal"
      @close="showManualModal = false"
      @saved="toast.success(t('common.actions.save'))"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useBridge, useSources, useSync } from '@/bridge'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { useConfirm, useToast } from '@/ui/primitives'
import { ManualQsoModal } from '@/ui/qso'
import LanguageSettingsSection from './LanguageSettingsSection.vue'
import NavigationSettingsSection from './NavigationSettingsSection.vue'
import SourcesSettingsSection from './SourcesSettingsSection.vue'

const bridge = useBridge()
const { viewScope } = useSources()
const { syncing, syncSelectedSources } = useSync()
const { volume, loadPreferences, setVolume } = useAudioPlayer()
const toast = useToast()
const { confirm } = useConfirm()

const showManualModal = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const pendingImporterId = ref<'adif' | 'fmo-backup'>('adif')

const importAccept = computed(() =>
  pendingImporterId.value === 'adif' ? '.adi,.adif,.txt' : '.db,.sqlite,.zip'
)

function triggerImport(importerId: 'adif' | 'fmo-backup') {
  pendingImporterId.value = importerId
  const input = fileInputRef.value
  if (input) {
    input.value = ''
    input.click()
  }
}

async function onFileSelected(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const buffer = await file.arrayBuffer()
    const payload =
      pendingImporterId.value === 'adif' ? new TextDecoder().decode(buffer) : new Uint8Array(buffer)
    const report = await bridge.engine.importData(pendingImporterId.value, payload, {
      importerOptions: { fileName: file.name }
    })
    toast.success(`+${report.inserted} / ~${report.updated}`)
  } catch (err) {
    toast.error(translateError(err))
  }
}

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
.settings-content {
  max-width: 860px;
  margin: 0 auto;
  width: 100%;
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

.hidden-file-input {
  display: none;
}
</style>
