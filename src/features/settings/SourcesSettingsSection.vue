<template>
  <section class="settings-section fmo-card">
    <div class="section-head">
      <h3 class="section-title">{{ t('settings.sections.sources') }}</h3>
      <button type="button" class="fmo-btn fmo-btn-primary fmo-btn-sm" @click="openAddModal">
        + {{ t('common.actions.add') }}
      </button>
    </div>

    <div v-if="sources.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>

    <SourceConnectionCard
      v-for="src in sources"
      :key="src.id"
      :source="src"
      :snapshot="connectionStates[src.id]"
      :is-primary="viewScope.state.primarySourceId === src.id"
    >
      <template #actions>
        <button
          v-if="viewScope.state.primarySourceId !== src.id"
          type="button"
          class="fmo-btn fmo-btn-sm action-btn"
          @click="viewScope.setPrimarySource(src.id)"
        >
          Primary
        </button>
        <button
          v-if="src.type === 'fmo'"
          type="button"
          class="fmo-btn fmo-btn-sm action-btn"
          :disabled="syncing"
          @click="handleSync(src.id)"
        >
          {{ t('common.actions.sync') }}
        </button>
        <button
          v-if="src.type === 'fmo'"
          type="button"
          class="fmo-btn fmo-btn-sm action-btn"
          @click="handleDownloadBackup(src)"
        >
          {{ t('logs.export.fmoZip') }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm action-btn" @click="openEditModal(src)">
          {{ t('common.actions.edit') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-sm fmo-btn-danger action-btn"
          @click="handleRemove(src)"
        >
          {{ t('common.actions.delete') }}
        </button>
      </template>
    </SourceConnectionCard>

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
import { SourceConnectionCard } from '@/ui/source'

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

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

.action-btn {
  margin-right: 6px;
  margin-bottom: 4px;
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
