<template>
  <div class="messages-view">
    <div class="view-header">
      <h2 class="page-title">{{ t('messages.title') }}</h2>
      <div class="header-actions">
        <button
          type="button"
          class="fmo-btn fmo-btn-sm"
          :disabled="loading || !messaging"
          @click="loadMessages(true)"
        >
          {{ t('common.actions.refresh') }}
        </button>
      </div>
    </div>

    <div v-if="!messaging" class="empty-card fmo-card">
      {{ t('common.status.disconnected') }}
    </div>

    <template v-else>
      <div class="compose-card fmo-card">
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
          rows="2"
          class="fmo-input compose-text"
          :placeholder="t('messages.placeholder')"
        ></textarea>
        <div class="compose-footer">
          <button
            type="button"
            class="fmo-btn fmo-btn-primary"
            :disabled="sending || !composeTo.trim() || !composeBody.trim()"
            @click="handleSend"
          >
            {{ t('messages.send') }}
          </button>
        </div>
      </div>

      <div class="msg-list fmo-card">
        <div v-if="messages.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
        <div
          v-for="item in messages"
          :key="String(item.messageId)"
          class="msg-row"
          :class="{ unread: !item.isRead }"
          @click="openDetail(item)"
        >
          <div class="msg-head">
            <strong class="msg-from">{{ item.from }}</strong>
            <span class="msg-time">{{ formatUtcDateTime(item.timestamp) }}</span>
          </div>
          <div v-if="details[String(item.messageId)]" class="msg-body">
            {{ details[String(item.messageId)]?.message || '' }}
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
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
import { CallsignInput, useToast } from '@/ui/primitives'

const bridge = useBridge()
const { primarySource } = useSources()
const toast = useToast()

const loading = ref(false)
const sending = ref(false)
const messages = ref<FmoMessageSummary[]>([])
const details = reactive<Record<string, FmoMessageDetail>>({})

const composeTo = ref('')
const composeSsid = ref(0)
const composeBody = ref('')

const messaging = computed(() => {
  const id = primarySource.value?.id
  if (!id) return null
  const client = bridge.engine.connections.getClient(id)
  return client instanceof FmoSourceClient ? new FmoMessagingCapability(client) : null
})

async function loadMessages(reset = false) {
  if (!messaging.value) return
  loading.value = true
  try {
    const res = await messaging.value.getList(30, 0)
    messages.value = reset ? res.list : res.list
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    loading.value = false
  }
}

async function openDetail(item: FmoMessageSummary) {
  if (!messaging.value) return
  const key = String(item.messageId)
  try {
    const detail = await messaging.value.getDetail(item.messageId)
    if (detail) {
      details[key] = detail
    }
    if (!item.isRead) {
      await messaging.value.setRead(item.messageId)
      item.isRead = true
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
    toast.success(t('messages.send'))
    await loadMessages(true)
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    sending.value = false
  }
}

watch(messaging, (cap) => {
  if (cap) void loadMessages(true)
})

onMounted(async () => {
  await bridge.init()
  if (messaging.value) {
    await loadMessages(true)
  }
})
</script>

<style scoped>
.view-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.page-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.empty-card {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-tertiary);
}

.compose-card {
  padding: 14px;
  margin-bottom: 14px;
}

.compose-row {
  display: flex;
  margin-bottom: 8px;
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
  margin-top: 8px;
  display: flex;
  justify-content: flex-end;
}

.msg-list {
  padding: 10px;
}

.empty-tip {
  padding: 24px 0;
  text-align: center;
  color: var(--text-tertiary);
}

.msg-row {
  padding: 10px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  cursor: pointer;
}

.msg-row.unread {
  border-color: var(--component-message-item-active-border);
  background: var(--component-message-item-active-bg);
}

.msg-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.84rem;
}

.msg-from {
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.msg-time {
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.msg-body {
  margin-top: 6px;
  font-size: 0.88rem;
  color: var(--text-primary);
  white-space: pre-wrap;
}
</style>
