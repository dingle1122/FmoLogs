<template>
  <div class="theme-view">
    <div class="view-header">
      <h2 class="page-title">{{ t('nav.theme') }}</h2>
      <div class="header-actions">
        <button type="button" class="fmo-btn fmo-btn-sm" @click="triggerUpload">
          {{ t('common.actions.import') }} .css
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm action-ml" @click="handleDownloadSample">
          {{ t('common.actions.export') }} Sample
        </button>
      </div>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      accept=".css,text/css"
      class="hidden-input"
      @change="onFileUpload"
    />

    <div class="theme-list fmo-card">
      <div
        class="theme-row"
        :class="{ active: activeThemeId === DEFAULT_THEME_ID }"
        @click="selectTheme(DEFAULT_THEME_ID)"
      >
        <span class="theme-name">Default</span>
        <span v-if="activeThemeId === DEFAULT_THEME_ID" class="active-tag">ACTIVE</span>
      </div>

      <div
        v-for="item in themes"
        :key="item.id"
        class="theme-row"
        :class="{ active: activeThemeId === item.id }"
        @click="selectTheme(item.id)"
      >
        <span class="theme-name">{{ item.name }}</span>
        <div class="row-actions" @click.stop>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm"
            @click="downloadThemeCss(item.name, item.css)"
          >
            {{ t('common.actions.export') }}
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-danger action-ml"
            @click="handleDelete(item)"
          >
            {{ t('common.actions.delete') }}
          </button>
        </div>
      </div>
    </div>

    <div class="editor-card fmo-card">
      <h3 class="editor-title">{{ t('common.actions.add') }} / CSS</h3>
      <input
        v-model="draftName"
        type="text"
        class="fmo-input editor-name"
        placeholder="Theme Name"
      />
      <textarea
        v-model="draftCss"
        rows="8"
        class="fmo-input editor-textarea"
        placeholder=":root { --brand-primary: #2563eb; }"
      ></textarea>
      <div class="editor-footer">
        <button type="button" class="fmo-btn fmo-btn-primary" @click="handleSaveDraft">
          {{ t('common.actions.save') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { DEFAULT_THEME_ID, validateThemeCss, type CustomThemePreset } from '@fmologs/app-data'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import { applyActiveTheme, downloadThemeCss, fileNameToThemeName } from '@/styles/themeManager'
import sampleThemeCss from '@/styles/theme-sample.css?raw'
import { useConfirm, useToast } from '@/ui/primitives'

const bridge = useBridge()
const toast = useToast()
const { confirm } = useConfirm()

const themes = ref<CustomThemePreset[]>([])
const activeThemeId = ref<string>(DEFAULT_THEME_ID)
const draftName = ref('')
const draftCss = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)

async function loadThemes() {
  themes.value = await bridge.appData.theme.listThemes()
  activeThemeId.value = await bridge.appData.theme.getActiveThemeId()
  applyActiveTheme(themes.value, activeThemeId.value)
}

async function selectTheme(id: string) {
  activeThemeId.value = id
  await bridge.appData.theme.setActiveThemeId(id)
  applyActiveTheme(themes.value, id)
}

function triggerUpload() {
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
    fileInputRef.value.click()
  }
}

async function onFileUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const text = await file.text()
  const name = fileNameToThemeName(file.name)
  await saveThemePreset(name, text)
}

async function handleSaveDraft() {
  await saveThemePreset(draftName.value || 'Custom Theme', draftCss.value)
}

async function saveThemePreset(name: string, css: string) {
  const validation = validateThemeCss(css)
  if (!validation.valid) {
    toast.error(validation.errorCode || 'CSS_INVALID')
    return
  }
  const now = Date.now()
  const existing = themes.value.find((item) => item.name === name.trim())
  const preset: CustomThemePreset = {
    id: existing?.id || `theme_${now}`,
    name: name.trim() || 'Custom Theme',
    css: validation.normalizedCss,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  }
  themes.value = await bridge.appData.theme.upsertTheme(preset)
  await selectTheme(preset.id)
  draftName.value = ''
  draftCss.value = ''
  toast.success(t('common.actions.save'))
}

async function handleDelete(item: CustomThemePreset) {
  const ok = await confirm({
    title: t('common.actions.delete'),
    message: item.name,
    danger: true
  })
  if (!ok) return
  themes.value = await bridge.appData.theme.deleteTheme(item.id)
  activeThemeId.value = await bridge.appData.theme.getActiveThemeId()
  applyActiveTheme(themes.value, activeThemeId.value)
}

async function handleDownloadSample() {
  await downloadThemeCss('default-theme-sample', sampleThemeCss)
}

onMounted(async () => {
  await bridge.init()
  await loadThemes()
})
</script>

<style scoped>
.view-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.page-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.header-actions {
  display: flex;
  align-items: center;
}

.action-ml {
  margin-left: 8px;
}

.hidden-input {
  display: none;
}

.theme-list {
  padding: 12px;
  margin-bottom: 14px;
}

.theme-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  cursor: pointer;
}

.theme-row.active {
  border-color: var(--theme-accent-primary);
  background: var(--theme-surface-accent-soft);
}

.theme-name {
  font-weight: 600;
}

.active-tag {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--theme-accent-primary);
}

.editor-card {
  padding: 16px;
}

.editor-title {
  margin: 0 0 10px 0;
  font-size: 1rem;
}

.editor-name {
  margin-bottom: 10px;
}

.editor-textarea {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  resize: vertical;
}

.editor-footer {
  margin-top: 10px;
  display: flex;
  justify-content: flex-end;
}
</style>
