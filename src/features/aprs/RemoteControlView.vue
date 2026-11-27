<template>
  <div class="aprs-view">
    <h2 class="page-title">{{ t('aprs.title') }}</h2>

    <section class="card-block fmo-card">
      <div class="card-head">
        <h3 class="card-title">{{ t('aprs.server') }}</h3>
        <span class="conn-badge" :class="{ available: nativeAvailable }">
          {{ nativeAvailable ? t('common.status.connected') : 'Web' }}
        </span>
      </div>
      <div class="server-row">
        <select v-model="activeServerId" class="fmo-input server-select" @change="onServerChange">
          <option v-for="srv in servers" :key="srv.id" :value="srv.id">
            {{ srv.url }}
          </option>
        </select>
        <button type="button" class="fmo-btn fmo-btn-sm add-srv-btn" @click="showAddServer = true">
          + {{ t('common.actions.add') }}
        </button>
      </div>
    </section>

    <section class="card-block fmo-card">
      <h3 class="card-title">{{ t('aprs.sendCommand') }}</h3>
      <div class="form-grid">
        <div class="field-item">
          <label class="field-label">From Callsign</label>
          <CallsignInput v-model="fromCallsign" placeholder="BG1AAA-9" />
        </div>
        <div class="field-item">
          <label class="field-label">To Callsign</label>
          <CallsignInput v-model="toCallsign" placeholder="BG1AAA-10" />
        </div>
        <div class="field-item">
          <label class="field-label">Command</label>
          <input
            v-model="commandText"
            type="text"
            class="fmo-input"
            placeholder="NEXT / PREV / STATUS"
          />
        </div>
      </div>

      <div class="quick-cmd-row">
        <button
          v-for="cmd in quickCommands"
          :key="cmd"
          type="button"
          class="fmo-btn fmo-btn-sm quick-cmd-btn"
          @click="commandText = cmd"
        >
          {{ cmd }}
        </button>
      </div>

      <div class="send-footer">
        <button
          type="button"
          class="fmo-btn fmo-btn-primary"
          :disabled="sending || !fromCallsign.trim() || !toCallsign.trim() || !commandText.trim()"
          @click="handleSend"
        >
          {{ sending ? t('common.status.loading') : t('aprs.sendCommand') }}
        </button>
      </div>
    </section>

    <section class="card-block fmo-card">
      <div class="card-head">
        <h3 class="card-title">{{ t('aprs.history') }} ({{ history.length }})</h3>
        <button
          v-if="history.length > 0"
          type="button"
          class="fmo-btn fmo-btn-sm"
          @click="handleClearHistory"
        >
          {{ t('aprs.clearHistory') }}
        </button>
      </div>
      <div v-if="history.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
      <div v-else class="timeline-list">
        <div v-for="(item, idx) in history" :key="`${item.timestamp}-${idx}`" class="timeline-item">
          <span class="timeline-dot" :class="`dot-${item.operationType}`"></span>
          <div class="timeline-body">
            <div class="history-top">
              <span class="history-type">{{ item.type }}</span>
              <span class="history-time">{{ item.timestamp }}</span>
            </div>
            <div class="history-msg">{{ item.message }}</div>
          </div>
        </div>
      </div>
    </section>

    <BaseModal
      :visible="showAddServer"
      :title="t('common.actions.add')"
      max-width="420px"
      @close="showAddServer = false"
    >
      <input
        v-model.trim="newServerUrl"
        type="text"
        class="fmo-input"
        placeholder="wss://example.com/api/ws"
      />
      <template #footer>
        <div class="send-footer">
          <button type="button" class="fmo-btn" @click="showAddServer = false">
            {{ t('common.actions.cancel') }}
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-primary add-srv-btn"
            @click="handleAddServer"
          >
            {{ t('common.actions.save') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { AprsHistoryRecord, AprsServerItem } from '@fmologs/app-data'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import { getPlatform } from '@/platform'
import { BaseModal, CallsignInput, useToast } from '@/ui/primitives'
import { calculateAPRS } from './core/aprsPasscode'

const bridge = useBridge()
const toast = useToast()

const servers = ref<AprsServerItem[]>([])
const activeServerId = ref('default')
const history = ref<AprsHistoryRecord[]>([])
const sending = ref(false)
const showAddServer = ref(false)
const newServerUrl = ref('')

const fromCallsign = ref('')
const toCallsign = ref('')
const commandText = ref('')

const quickCommands = ['PREV', 'NEXT', 'STATUS', 'REBOOT']
const nativeAvailable = computed(() => getPlatform().aprs.isAvailable())

async function onServerChange() {
  await bridge.appData.aprs.setActiveServerId(activeServerId.value)
}

async function handleAddServer() {
  if (!newServerUrl.value) return
  const next: AprsServerItem = {
    id: `srv_${Date.now()}`,
    url: newServerUrl.value,
    isDefault: false
  }
  const updated = [...servers.value, next]
  await bridge.appData.aprs.saveServerList(updated)
  servers.value = updated
  activeServerId.value = next.id
  await bridge.appData.aprs.setActiveServerId(next.id)
  newServerUrl.value = ''
  showAddServer.value = false
}

async function handleSend() {
  const mycall = fromCallsign.value.trim().toUpperCase()
  const tocall = toCallsign.value.trim().toUpperCase()
  const cmd = commandText.value.trim()
  if (!mycall || !tocall || !cmd) return

  const packet = `${mycall}>APFMO4::${tocall.padEnd(9, ' ')}:${cmd}`
  sending.value = true
  try {
    const passcode = String(calculateAPRS(mycall.split('-')[0]))
    const res = await getPlatform().aprs.sendCommand({
      mycall,
      passcode,
      tocall,
      rawPacket: packet
    })
    history.value = await bridge.appData.aprs.appendHistory({
      operationType: res.success ? 'success' : 'fail',
      success: res.success,
      type: res.type || 'CMD',
      message: res.message || cmd,
      raw: res.raw || packet
    })
    if (res.success) {
      commandText.value = ''
      toast.success(t('aprs.sendCommand'))
    } else {
      toast.error(res.message || t('errors.ERR_UNKNOWN'))
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    history.value = await bridge.appData.aprs.appendHistory({
      operationType: 'fail',
      success: false,
      type: 'CMD',
      message: msg
    })
    toast.error(msg)
  } finally {
    sending.value = false
  }
}

async function handleClearHistory() {
  await bridge.appData.aprs.clearHistory()
  history.value = []
}

onMounted(async () => {
  await bridge.init()
  servers.value = await bridge.appData.aprs.getServerList()
  activeServerId.value = await bridge.appData.aprs.getActiveServerId()
  history.value = await bridge.appData.aprs.getHistory()
})
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.card-block {
  padding: 16px;
  margin-bottom: 14px;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.card-title {
  margin: 0 0 10px 0;
  font-size: 1rem;
  font-weight: 600;
}

.card-head .card-title {
  margin-bottom: 0;
}

.conn-badge {
  font-size: 0.76rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--status-neutral-bg);
  color: var(--status-neutral-text);
}

.conn-badge.available {
  background: var(--status-success-bg);
  color: var(--status-success-text);
}

.server-row {
  display: flex;
  align-items: center;
}

.server-select {
  flex: 1;
}

.add-srv-btn {
  margin-left: 8px;
  white-space: nowrap;
}

.form-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.field-item {
  flex: 1 1 180px;
  margin: 6px;
}

.field-label {
  display: block;
  margin-bottom: 4px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.quick-cmd-row {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
}

.quick-cmd-btn {
  margin-right: 6px;
  margin-bottom: 4px;
}

.send-footer {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
}

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

.timeline-item {
  display: flex;
  align-items: flex-start;
  padding: 8px 10px;
  border-radius: 8px;
  margin-bottom: 6px;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
}

.timeline-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-top: 5px;
  margin-right: 10px;
  flex-shrink: 0;
}

.dot-send {
  background: var(--component-timeline-dot-send-bg);
  box-shadow: 0 0 0 3px var(--component-timeline-dot-send-ring);
}

.dot-success {
  background: var(--component-timeline-dot-success-bg);
  box-shadow: 0 0 0 3px var(--component-timeline-dot-success-ring);
}

.dot-fail {
  background: var(--component-timeline-dot-fail-bg);
  box-shadow: 0 0 0 3px var(--component-timeline-dot-fail-ring);
}

.timeline-body {
  flex: 1;
  min-width: 0;
}

.history-top {
  display: flex;
  justify-content: space-between;
  font-size: 0.76rem;
  color: var(--text-tertiary);
}

.history-type {
  font-weight: 700;
}

.history-msg {
  margin-top: 4px;
  font-size: 0.85rem;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  word-break: break-all;
}
</style>
