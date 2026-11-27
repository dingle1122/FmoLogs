<template>
  <div
    class="friend-card"
    :class="{ 'friend-card-today': item.todayCount > 0 }"
    @click="emit('select', item.callsign)"
  >
    <div class="friend-head">
      <span class="friend-callsign">{{ item.callsign }}</span>
      <span class="friend-count">{{ item.count }}</span>
    </div>
    <div class="friend-meta">
      <span>{{ formatUtcDate(item.lastTimestamp) }}</span>
      <span v-if="item.lastGrid" class="friend-grid">{{ item.lastGrid }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatUtcDate, type OldFriendItem } from '@fmologs/qso-core'

defineProps<{
  item: OldFriendItem
}>()

const emit = defineEmits<{
  (e: 'select', callsign: string): void
}>()
</script>

<style scoped>
.friend-card {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--bg-friend-card);
  border: 1px solid var(--border-friend-card);
  cursor: pointer;
  transition:
    transform 0.15s,
    border-color 0.15s;
}

.friend-card:hover {
  border-color: var(--theme-accent-primary);
}

.friend-card-today {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
}

.friend-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.friend-callsign {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  font-size: 1rem;
  color: var(--text-primary);
}

.friend-count {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--theme-accent-primary);
}

.friend-meta {
  margin-top: 6px;
  font-size: 0.78rem;
  color: var(--text-tertiary);
  display: flex;
  justify-content: space-between;
}

.friend-grid {
  font-family: 'IntelOneMono', ui-monospace, monospace;
}
</style>
