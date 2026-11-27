<template>
  <div class="theme-settings-view">
    <div class="theme-settings-content">
      <div class="theme-page-header">
        <h1 class="theme-page-title">{{ t('nav.theme') }}</h1>
      </div>

      <div class="theme-toolbar">
        <button type="button" class="fmo-btn fmo-btn-primary tool-btn" @click="triggerUpload">
          {{ t('common.actions.import') }} .css
        </button>
        <button
          type="button"
          class="fmo-btn tool-btn"
          :disabled="activeThemeId === DEFAULT_THEME_ID"
          @click="selectTheme(DEFAULT_THEME_ID)"
        >
          {{ t('common.actions.reset') }}
        </button>
        <button type="button" class="fmo-btn tool-btn" @click="showSample = !showSample">
          {{ showSample ? t('common.actions.close') : 'Sample CSS' }}
        </button>
      </div>

      <form class="theme-url-import" @submit.prevent="handleImportUrl">
        <input
          v-model.trim="themeUrl"
          class="fmo-input url-input"
          type="url"
          placeholder="https://example.com/theme.css"
        />
        <input
          v-model.trim="themeUrlName"
          class="fmo-input name-input"
          type="text"
          placeholder="Theme Name"
        />
        <button type="submit" class="fmo-btn" :disabled="importingUrl || !themeUrl">
          {{ importingUrl ? t('common.status.loading') : t('common.actions.import') }}
        </button>
      </form>

      <div v-if="showSample" class="theme-example-panel fmo-card">
        <div class="theme-example-actions">
          <button type="button" class="fmo-btn fmo-btn-sm" @click="copySample">
            {{ copied ? 'OK' : t('common.actions.copy') }}
          </button>
          <button type="button" class="fmo-btn fmo-btn-sm action-ml" @click="handleDownloadSample">
            {{ t('common.actions.export') }} Sample
          </button>
        </div>
        <pre class="theme-example-code"><code>{{ sampleThemeCss }}</code></pre>
      </div>

      <input
        ref="fileInputRef"
        type="file"
        accept=".css,text/css"
        class="hidden-input"
        @change="onFileUpload"
      />

      <div class="theme-list">
        <article
          class="theme-card fmo-card"
          :class="{ active: activeThemeId === DEFAULT_THEME_ID }"
          @click="selectTheme(DEFAULT_THEME_ID)"
        >
          <div class="theme-card-top">
            <h3 class="theme-card-title">Default</h3>
            <span v-if="activeThemeId === DEFAULT_THEME_ID" class="active-badge">ACTIVE</span>
          </div>
        </article>

        <article
          v-for="item in themes"
          :key="item.id"
          class="theme-card fmo-card"
          :class="{ active: activeThemeId === item.id }"
          @click="selectTheme(item.id)"
        >
          <div class="theme-card-top">
            <h3 class="theme-card-title">{{ item.name }}</h3>
            <div class="row-actions" @click.stop>
              <span v-if="activeThemeId === item.id" class="active-badge">ACTIVE</span>
              <button
                type="button"
                class="fmo-btn fmo-btn-sm action-ml"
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
        </article>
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
          rows="7"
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
const themeUrl = ref('')
const themeUrlName = ref('')
const importingUrl = ref(false)
const showSample = ref(false)
const copied = ref(false)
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

async function handleImportUrl() {
  if (!themeUrl.value) return
  importingUrl.value = true
  try {
    const res = await bridge.engine.hooks.httpFetch(themeUrl.value)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const cssText = await res.text()
    const inferredName =
      themeUrlName.value || fileNameToThemeName(themeUrl.value.split('/').pop() || '')
    await saveThemePreset(inferredName, cssText)
    themeUrl.value = ''
    themeUrlName.value = ''
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  } finally {
    importingUrl.value = false
  }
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

async function copySample() {
  try {
    await navigator.clipboard.writeText(sampleThemeCss)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    /* ignore */
  }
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
.theme-settings-content {
  max-width: 820px;
  margin: 0 auto;
}

.theme-page-title {
  margin: 0 0 0.75rem 0;
  font-size: 1.3rem;
  font-weight: 600;
}

.theme-toolbar {
  display: flex;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.tool-btn {
  margin-right: 8px;
  margin-bottom: 6px;
}

.theme-url-import {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 14px;
}

.url-input {
  flex: 2 1 220px;
  margin-right: 8px;
  margin-bottom: 6px;
}

.name-input {
  flex: 1 1 140px;
  margin-right: 8px;
  margin-bottom: 6px;
}

.theme-example-panel {
  padding: 14px;
  margin-bottom: 14px;
}

.theme-example-actions {
  margin-bottom: 8px;
}

.theme-example-code {
  margin: 0;
  padding: 10px;
  border-radius: 6px;
  background: var(--theme-surface-subtle);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.78rem;
  overflow-x: auto;
  max-height: 220px;
}

.hidden-input {
  display: none;
}

.theme-card {
  padding: 12px 14px;
  margin-bottom: 8px;
  cursor: pointer;
}

.theme-card.active {
  border-color: var(--theme-accent-primary);
  background: var(--theme-surface-accent-soft);
}

.theme-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.theme-card-title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 600;
}

.active-badge {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--theme-accent-primary);
}

.action-ml {
  margin-left: 8px;
}

.editor-card {
  padding: 16px;
  margin-top: 14px;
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
