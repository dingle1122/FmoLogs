<template>
  <div class="message-view">
    <div v-if="!messaging" class="empty-card fmo-card">
      {{ t('common.status.disconnected') }}
    </div>

    <div v-else class="message-layout">
      <!-- 左侧：消息列表 -->
      <div class="message-list-section fmo-card" :class="{ 'mobile-hidden': showDetail }">
        <button
          type="button"
          class="fmo-btn fmo-btn-primary send-message-btn"
          @click="openCompose()"
        >
          {{ t('messages.send') }}
        </button>

        <div class="action-buttons">
          <button
            type="button"
            class="fmo-btn fmo-btn-sm refresh-btn"
            :disabled="loading"
            @click="loadMessages(true)"
          >
            {{ t('common.actions.refresh') }}
          </button>
          <button
            v-if="messages.length > 0"
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-danger clear-btn"
            @click="handleDeleteAll"
          >
            {{ t('common.actions.clear') }}
          </button>
        </div>

        <div class="message-list-container">
          <div v-if="loading && messages.length === 0" class="list-empty">
            {{ t('common.status.loading') }}
          </div>
          <div v-else-if="messages.length === 0" class="list-empty">
            {{ t('common.status.empty') }}
          </div>
          <div v-else class="message-list">
            <div
              v-for="msg in messages"
              :key="String(msg.messageId)"
              class="message-item"
              :class="{
                unread: !msg.isRead,
                active: selectedMessageId === msg.messageId
              }"
              @click="selectMessage(msg)"
            >
              <div class="message-item-header">
                <span class="sender">{{ msg.from }}</span>
                <span v-if="!msg.isRead" class="unread-indicator">{{ t('messages.unread') }}</span>
              </div>
              <div class="message-item-time">
                {{ formatUtcDateTime(msg.timestamp) }}
              </div>
            </div>

            <button
              v-if="nextAnchorId > 0"
              type="button"
              class="load-more-btn"
              :disabled="loading"
              @click="loadMessages(false)"
            >
              {{ loading ? t('common.status.loading') : '...' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 右侧：消息详情 -->
      <div class="message-detail-section fmo-card" :class="{ 'mobile-hidden': !showDetail }">
        <div v-if="!currentDetail" class="detail-empty">
          {{ t('common.status.empty') }}
        </div>
        <template v-else>
          <div class="detail-header">
            <button type="button" class="fmo-btn fmo-btn-sm" @click="showDetail = false">
              &lsaquo; {{ t('messages.title') }}
            </button>
            <div class="detail-header-actions">
              <button
                type="button"
                class="fmo-btn fmo-btn-sm fmo-btn-primary"
                @click="openCompose(currentDetail.from || currentDetail.callsign || '')"
              >
                {{ t('messages.send') }}
              </button>
              <button
                type="button"
                class="fmo-btn fmo-btn-sm fmo-btn-danger del-btn"
                @click="handleDeleteCurrent"
              >
                {{ t('common.actions.delete') }}
              </button>
            </div>
          </div>

          <div class="email-header">
            <div class="email-meta-line">
              <strong class="sender-name-highlight">{{
                currentDetail.from || currentDetail.callsign
              }}</strong>
            </div>
            <div v-if="currentDetail.timestamp" class="email-time">
              {{ formatUtcDateTime(currentDetail.timestamp) }} UTC
            </div>
          </div>

          <div class="email-body">{{ currentDetail.message || '' }}</div>
        </template>
      </div>
    </div>

    <BaseModal
      :visible="showComposeModal"
      :title="t('messages.send')"
      max-width="480px"
      @close="showComposeModal = false"
    >
      <div class="compose-row">
        <div class="compose-cs">
          <CallsignInput v-model="composeTo" placeholder="BG1AAA" />
        </div>
        <div class="compose-ssid">
          <input
            v-model.number="composeSsid"
            type="number"
            min="0"
            max="15"
            class="fmo-input"
            placeholder="SSID"
          />
        </div>
      </div>
      <textarea
        v-model="composeBody"
        rows="4"
        class="fmo-input compose-text"
        :placeholder="t('messages.placeholder')"
      ></textarea>
      <template #footer>
        <div class="compose-footer">
          <button type="button" class="fmo-btn" @click="showComposeModal = false">
            {{ t('common.actions.cancel') }}
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-primary send-ok-btn"
            :disabled="sending || !composeTo.trim() || !composeBody.trim()"
            @click="handleSend"
          >
            {{ t('messages.send') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  FmoMessagingCapability,
  FmoSourceClient,
  type FmoMessageDetail,
  type FmoMessageSummary
} from '@fmologs/adapter-fmo'
import { useBridge, useSources } from '@/bridge'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { formatUtcDateTime } from '@/i18n/format'
import { BaseModal, CallsignInput, useConfirm, useToast } from '@/ui/primitives'

const bridge = useBridge()
const { primarySource } = useSources()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(false)
const sending = ref(false)
const messages = ref<FmoMessageSummary[]>([])
const nextAnchorId = ref(0)
const selectedMessageId = ref<string | number | null>(null)
const currentDetail = ref<FmoMessageDetail | null>(null)
const showDetail = ref(false)
const showComposeModal = ref(false)

const composeTo = ref('')
const composeSsid = ref(0)
const composeBody = ref('')

const messaging = computed(() => {
  const id = primarySource.value?.id
  if (!id) return null
  const client = bridge.engine.connections.getClient(id)
  return client instanceof FmoSourceClient ? new FmoMessagingCapability(client) : null
})

function openCompose(replyTo = '') {
  if (replyTo) {
    const [cs, ssidStr] = replyTo.split('-')
    composeTo.value = cs || ''
    composeSsid.value = ssidStr ? Number(ssidStr) || 0 : 0
  }
  showComposeModal.value = true
}

async function loadMessages(reset = true) {
  if (!messaging.value) return
  loading.value = true
  try {
    const anchor = reset ? 0 : nextAnchorId.value
    const res = await messaging.value.getList(20, anchor)
    messages.value = reset ? res.list : [...messages.value, ...res.list]
    nextAnchorId.value = res.nextAnchorId
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    loading.value = false
  }
}

async function selectMessage(msg: FmoMessageSummary) {
  if (!messaging.value) return
  selectedMessageId.value = msg.messageId
  showDetail.value = true
  try {
    const detail = await messaging.value.getDetail(msg.messageId)
    currentDetail.value = detail || { ...msg }
    if (!msg.isRead) {
      await messaging.value.setRead(msg.messageId)
      msg.isRead = true
    }
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleSend() {
  if (!messaging.value) return
  sending.value = true
  try {
    await messaging.value.sendMessage(
      composeTo.value,
      composeSsid.value || 0,
      composeBody.value.trim()
    )
    composeBody.value = ''
    showComposeModal.value = false
    toast.success(t('messages.send'))
    await loadMessages(true)
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    sending.value = false
  }
}

async function handleDeleteCurrent() {
  if (!messaging.value || selectedMessageId.value === null) return
  const ok = await confirm({
    title: t('common.actions.delete'),
    message: String(currentDetail.value?.from || selectedMessageId.value),
    danger: true
  })
  if (!ok) return
  try {
    await messaging.value.deleteItem(selectedMessageId.value)
    messages.value = messages.value.filter((m) => m.messageId !== selectedMessageId.value)
    selectedMessageId.value = null
    currentDetail.value = null
    showDetail.value = false
    toast.success(t('common.actions.delete'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleDeleteAll() {
  if (!messaging.value) return
  const ok = await confirm({
    title: t('common.actions.clear'),
    message: t('messages.title'),
    danger: true
  })
  if (!ok) return
  try {
    await messaging.value.deleteAll()
    messages.value = []
    selectedMessageId.value = null
    currentDetail.value = null
    showDetail.value = false
    toast.success(t('common.actions.clear'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

watch(messaging, (cap) => {
  if (cap) void loadMessages(true)
})

onMounted(async () => {
  await bridge.init()
  if (messaging.value) await loadMessages(true)
})
</script>

<style scoped>
.message-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.empty-card {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-tertiary);
}

.message-layout {
  display: flex;
  flex: 1;
  min-height: 460px;
}

.message-list-section {
  width: 320px;
  flex-shrink: 0;
  padding: 12px;
  display: flex;
  flex-direction: column;
  margin-right: 12px;
}

.send-message-btn {
  width: 100%;
  margin-bottom: 8px;
}

.action-buttons {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.message-list-container {
  flex: 1;
  overflow-y: auto;
}

.list-empty,
.detail-empty {
  padding: 40px 12px;
  text-align: center;
  color: var(--text-tertiary);
}

.message-item {
  padding: 10px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  cursor: pointer;
}

.message-item:hover {
  border-color: var(--component-message-item-hover-border);
}

.message-item.active {
  border-color: var(--component-message-item-active-border);
  background: var(--component-message-item-active-bg);
}

.message-item-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sender {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
}

.unread-indicator {
  font-size: 0.7rem;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--brand-danger-strong);
  color: var(--theme-text-inverse);
}

.message-item-time {
  margin-top: 4px;
  font-size: 0.76rem;
  color: var(--text-tertiary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.load-more-btn {
  width: 100%;
  margin-top: 6px;
  padding: 6px;
  font-size: 0.82rem;
}

.message-detail-section {
  flex: 1;
  padding: 16px;
  display: flex;
  flex-direction: column;
}

.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-light);
}

.del-btn {
  margin-left: 8px;
}

.email-header {
  padding: 12px 0;
  border-bottom: 1px solid var(--border-light);
}

.sender-name-highlight {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 1.05rem;
  color: var(--component-message-accent-text);
}

.email-time {
  margin-top: 4px;
  font-size: 0.8rem;
  color: var(--text-tertiary);
}

.email-body {
  padding: 16px 0;
  white-space: pre-wrap;
  line-height: 1.65;
  font-size: 0.94rem;
}

.compose-row {
  display: flex;
  margin-bottom: 10px;
}

.compose-cs {
  flex: 1;
}

.compose-ssid {
  width: 90px;
  margin-left: 8px;
}

.compose-text {
  resize: vertical;
}

.compose-footer {
  display: flex;
  justify-content: flex-end;
}

.send-ok-btn {
  margin-left: 8px;
}

@media (max-width: 760px) {
  .message-list-section {
    width: 100%;
    margin-right: 0;
  }

  .mobile-hidden {
    display: none;
  }
}
</style>
