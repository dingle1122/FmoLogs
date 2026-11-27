<template>
  <section class="settings-section fmo-card">
    <div class="section-head">
      <h3 class="section-title">{{ t('settings.sections.sources') }}</h3>
      <div class="head-actions">
        <button
          v-if="sources.length > 1"
          type="button"
          class="fmo-btn fmo-btn-sm multi-btn"
          :class="{ 'fmo-btn-primary': viewScope.state.multiSelectMode }"
          @click="viewScope.setMultiSelectMode(!viewScope.state.multiSelectMode)"
        >
          {{ viewScope.state.multiSelectMode ? 'Multi: ON' : 'Multi: OFF' }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-primary fmo-btn-sm" @click="openAddModal">
          + {{ t('common.actions.add') }}
        </button>
      </div>
    </div>

    <div v-if="sources.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>

    <div
      v-for="(src, index) in sources"
      :key="src.id"
      class="address-card"
      :class="{
        active: isSelected(src.id),
        connecting: connectionStates[src.id]?.status === 'connecting'
      }"
      @click="handleCardClick(src.id)"
    >
      <div class="address-status">
        <span
          v-if="connectionStates[src.id]?.status === 'connecting'"
          class="status-connecting"
        ></span>
        <span
          v-else-if="connectionStates[src.id]?.status === 'connected' || isSelected(src.id)"
          class="status-active"
        ></span>
        <span v-else class="status-inactive"></span>
      </div>

      <div class="address-info">
        <div class="address-name">
          <span class="server-id-tag">{{ index + 1 }}</span>
          <span>{{ src.name }}</span>
          <span v-if="viewScope.state.primarySourceId === src.id" class="primary-badge">
            PRIMARY
          </span>
        </div>
        <div v-if="src.config?.host" class="address-url">
          {{ src.config.protocol || 'http' }}://{{ src.config.host }}
        </div>
        <div class="address-user-info">
          <span v-if="extractSourceCallsign(src)" class="user-callsign">
            {{ extractSourceCallsign(src) }}
          </span>
          <span v-if="src.uid" class="user-uid">UID: {{ src.uid }}</span>
        </div>
      </div>

      <div class="address-actions" @click.stop>
        <button
          v-if="viewScope.state.primarySourceId !== src.id"
          type="button"
          class="btn-icon"
          title="Primary"
          @click="viewScope.setPrimarySource(src.id)"
        >
          &#9733;
        </button>
        <button
          v-if="src.type === 'fmo' && src.config?.host"
          type="button"
          class="btn-icon"
          title="Open FMO"
          @click="openFmoPage(src)"
        >
          &#128065;
        </button>
        <button
          v-if="src.type === 'fmo'"
          type="button"
          class="btn-icon"
          :title="t('common.actions.sync')"
          :disabled="syncing"
          @click="handleSync(src.id)"
        >
          &#8635;
        </button>
        <button
          v-if="src.type === 'fmo'"
          type="button"
          class="btn-icon"
          :title="t('logs.export.fmoZip')"
          @click="handleDownloadBackup(src)"
        >
          &#8681;
        </button>
        <button
          type="button"
          class="btn-icon"
          :title="t('common.actions.edit')"
          @click="openEditModal(src)"
        >
          &#9998;
        </button>
        <button
          type="button"
          class="btn-icon btn-icon-danger"
          :title="t('common.actions.delete')"
          @click="handleRemove(src)"
        >
          &times;
        </button>
      </div>
    </div>

    <BaseModal
      :visible="showModal"
      :title="editingId ? t('common.actions.edit') : t('common.actions.add')"
      max-width="460px"
      @close="showModal = false"
    >
      <div class="field-group">
        <label class="field-label">Type</label>
        <select v-model="form.type" class="fmo-input" :disabled="Boolean(editingId)">
          <option value="fmo">FMO</option>
          <option value="manual">Manual</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label">Name</label>
        <input v-model="form.name" type="text" class="fmo-input" placeholder="FMO Station" />
      </div>
      <template v-if="form.type === 'fmo'">
        <div class="field-group">
          <label class="field-label">Protocol</label>
          <select v-model="form.protocol" class="fmo-input">
            <option value="http">http</option>
            <option value="https">https</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">Host</label>
          <input v-model="form.host" type="text" class="fmo-input" placeholder="192.168.1.100" />
        </div>
      </template>
      <div class="field-group">
        <label class="field-label">Callsign</label>
        <CallsignInput v-model="form.callsign" placeholder="BG1AAA" />
      </div>

      <template #footer>
        <div class="modal-footer-btns">
          <button type="button" class="fmo-btn" @click="showModal = false">
            {{ t('common.actions.cancel') }}
          </button>
          <button type="button" class="fmo-btn fmo-btn-primary save-btn" @click="handleSave">
            {{ t('common.actions.save') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </section>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { downloadFmoBackup, FmoSourceClient } from '@fmologs/adapter-fmo'
import type { SourceConfig } from '@fmologs/qso-core'
import { extractSourceCallsign, useBridge, useSources, useSync } from '@/bridge'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { BaseModal, CallsignInput, useConfirm, useToast } from '@/ui/primitives'

const bridge = useBridge()
const { sources, viewScope, connectionStates, saveSource, removeSource } = useSources()
const { syncing, syncSource } = useSync()
const toast = useToast()
const { confirm } = useConfirm()

const showModal = ref(false)
const editingId = ref<string | null>(null)
const form = reactive({
  type: 'fmo',
  name: '',
  protocol: 'http',
  host: '',
  callsign: ''
})

function isSelected(id: string): boolean {
  if (viewScope.state.multiSelectMode) {
    return viewScope.state.selectedSourceIds.includes(id)
  }
  return viewScope.state.primarySourceId === id
}

function handleCardClick(id: string) {
  if (viewScope.state.multiSelectMode) {
    const cur = viewScope.state.selectedSourceIds
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    void viewScope.setSelectedSources(next.length > 0 ? next : [id])
  } else {
    void viewScope.setPrimarySource(id)
  }
}

function openFmoPage(src: SourceConfig) {
  const host = String(src.config?.host || '')
  const protocol = String(src.config?.protocol || 'http')
  if (host) {
    window.open(`${protocol}://${host}`, '_blank', 'noopener,noreferrer')
  }
}

function openAddModal() {
  editingId.value = null
  form.type = 'fmo'
  form.name = ''
  form.protocol = 'http'
  form.host = ''
  form.callsign = ''
  showModal.value = true
}

function openEditModal(src: SourceConfig) {
  editingId.value = src.id
  form.type = src.type
  form.name = src.name
  form.protocol = String(src.config?.protocol || 'http')
  form.host = String(src.config?.host || '')
  form.callsign = extractSourceCallsign(src) || ''
  showModal.value = true
}

async function handleSave() {
  const now = Date.now()
  const existing = editingId.value ? sources.value.find((s) => s.id === editingId.value) : null
  const id = existing?.id || `src_${now}_${Math.random().toString(36).slice(2, 7)}`
  const config: Record<string, unknown> = { ...(existing?.config || {}) }
  if (form.type === 'fmo') {
    config.host = form.host.trim()
    config.protocol = form.protocol
  }
  if (form.callsign.trim()) {
    config.callsign = form.callsign.trim().toUpperCase()
  }

  const next: SourceConfig = {
    id,
    type: form.type,
    name: form.name.trim() || form.host.trim() || 'Station',
    enabled: true,
    uid: existing?.uid,
    config,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  }

  try {
    await saveSource(next)
    showModal.value = false
    toast.success(t('common.actions.save'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleRemove(src: SourceConfig) {
  const ok = await confirm({
    title: t('common.actions.delete'),
    message: src.name,
    danger: true
  })
  if (!ok) return
  try {
    await removeSource(src.id)
    toast.success(t('common.actions.delete'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleSync(sourceId: string) {
  try {
    await syncSource(sourceId, false)
    toast.success(t('common.actions.sync'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleDownloadBackup(src: SourceConfig) {
  try {
    const client = bridge.engine.connections.getClient(src.id)
    const host = String(src.config?.host || '')
    const protocol = String(src.config?.protocol || 'http') === 'https' ? 'https' : 'http'
    const res = await downloadFmoBackup({
      host,
      protocol,
      hooks: bridge.engine.hooks,
      client: client instanceof FmoSourceClient ? client : undefined
    })
    await bridge.engine.hooks.saveFile(res.filename, res.data, 'application/octet-stream')
    toast.success(res.filename)
  } catch (err) {
    toast.error(translateError(err))
  }
}
</script>

<style scoped>
.settings-section {
  padding: 16px;
  margin-bottom: 14px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.section-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.head-actions {
  display: flex;
  align-items: center;
}

.multi-btn {
  margin-right: 8px;
}

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

.address-card {
  display: flex;
  align-items: center;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  margin-bottom: 8px;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s;
}

.address-card:hover {
  border-color: var(--component-settings-address-hover-border);
  background: var(--component-settings-address-hover-bg);
}

.address-card.active {
  border-color: var(--component-settings-address-active-border);
  background: var(--component-settings-address-active-bg);
}

.address-status {
  margin-right: 12px;
  flex-shrink: 0;
}

.status-active,
.status-connecting,
.status-inactive {
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.status-active {
  background: var(--component-settings-status-active-bg);
  box-shadow: 0 0 6px var(--component-settings-status-active-shadow);
}

.status-connecting {
  background: var(--component-settings-status-connecting-bg);
}

.status-inactive {
  background: var(--text-disabled);
}

.address-info {
  flex: 1;
  min-width: 0;
}

.address-name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  font-weight: 600;
  font-size: 0.95rem;
}

.server-id-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 4px;
  margin-right: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  background: var(--component-settings-server-id-bg);
  color: var(--component-settings-server-id-text);
}

.primary-badge {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  background: var(--component-settings-primary-badge-bg);
  color: var(--component-settings-primary-badge-text);
}

.address-url {
  margin-top: 3px;
  font-size: 0.8rem;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-secondary);
}

.address-user-info {
  margin-top: 4px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.user-callsign {
  padding: 1px 7px;
  border-radius: 4px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.76rem;
  font-weight: 600;
  background: var(--component-settings-user-callsign-bg);
  color: var(--component-settings-user-callsign-text);
  margin-right: 6px;
}

.user-uid {
  padding: 1px 7px;
  border-radius: 4px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.74rem;
  background: var(--component-settings-user-uid-bg);
  color: var(--component-settings-user-uid-text);
}

.address-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-left: 8px;
}

.btn-icon {
  width: 28px;
  height: 28px;
  padding: 0;
  margin-left: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-secondary);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 0.9rem;
  cursor: pointer;
}

.btn-icon:hover {
  color: var(--component-settings-icon-hover-text);
  border-color: var(--component-settings-icon-hover-text);
}

.btn-icon-danger:hover {
  color: var(--color-danger);
  border-color: var(--color-danger);
}

.field-group {
  margin-bottom: 10px;
}

.field-label {
  display: block;
  margin-bottom: 4px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.modal-footer-btns {
  display: flex;
  justify-content: flex-end;
}

.save-btn {
  margin-left: 10px;
}
</style>
