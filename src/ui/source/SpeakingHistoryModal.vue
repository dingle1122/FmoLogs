<template>
  <BaseModal
    :visible="visible"
    :title="t('realtime.speaking.historyTitle')"
    :priority="40"
    max-width="560px"
    @close="emit('close')"
  >
    <div v-if="items.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
    <div v-else class="history-items">
      <div
        v-for="item in items"
        :key="`${item.callsign}-${item.lastSeenAt}`"
        class="speaking-row"
        @click="emit('select-callsign', item.callsign)"
      >
        <div class="speaking-main">
          <span class="speaking-cs">{{ item.callsign }}</span>
          <span v-if="item.grid" class="speaking-grid">{{ item.grid }}</span>
          <span v-if="item.relayName" class="speaking-relay">{{ item.relayName }}</span>
        </div>
        <span class="speaking-time">{{ formatRelativeTime(item.lastSeenAt) }}</span>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import type { SpeakingHistoryItem } from '@fmologs/qso-core'
import { t } from '@/i18n'
import { formatRelativeTime } from '@/i18n/format'
import BaseModal from '@/ui/primitives/BaseModal.vue'

defineProps<{
  visible: boolean
  items: SpeakingHistoryItem[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select-callsign', callsign: string): void
}>()
</script>

<style scoped>
.empty-tip {
  padding: 24px 0;
  text-align: center;
  color: var(--text-tertiary);
}

.speaking-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 9px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
  cursor: pointer;
}

.speaking-row:hover {
  border-color: var(--theme-accent-primary);
}

.speaking-cs {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  color: var(--text-primary);
}

.speaking-grid,
.speaking-relay {
  margin-left: 8px;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.speaking-time {
  font-size: 0.78rem;
  color: var(--text-tertiary);
  white-space: nowrap;
}
</style>
