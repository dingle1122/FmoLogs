<template>
  <div
    class="friend-card"
    :class="{ 'today-contact': item.todayCount > 0 }"
    @click="emit('select', item.callsign)"
  >
    <div class="friend-header">
      <div class="friend-callsign">
        <span>{{ item.callsign }}</span>
        <span class="contact-count">x{{ item.count }}</span>
      </div>
      <img v-if="item.todayCount > 0" src="/img/star_2b50.webp" alt="" class="today-star" />
    </div>
    <div class="friend-grid">
      <span v-if="item.lastGrid">{{ item.lastGrid }}</span>
      <span v-if="address" class="friend-address">{{ address }}</span>
      <span v-if="!item.lastGrid && !address">-</span>
    </div>
    <div class="friend-time">
      <div class="time-label">{{ formatUtcShort(item.firstTimestamp) }}</div>
      <div class="time-label">{{ formatUtcShort(item.lastTimestamp) }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { OldFriendItem } from '@fmologs/qso-core'

withDefaults(
  defineProps<{
    item: OldFriendItem
    address?: string
  }>(),
  {
    address: ''
  }
)

const emit = defineEmits<{
  (e: 'select', callsign: string): void
}>()

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function formatUtcShort(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '-'
  const d = new Date(ts * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`
}
</script>

<style scoped>
.friend-card {
  padding: 0.85rem 0.95rem;
  border-radius: 10px;
  background: var(--bg-friend-card);
  border: 1px solid var(--border-friend-card);
  cursor: pointer;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
  height: 100%;
}

.friend-card:hover {
  border-color: var(--theme-accent-primary);
  box-shadow: 0 3px 10px var(--shadow-card);
}

.friend-card.today-contact {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
}

.friend-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.friend-callsign {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.contact-count {
  margin-left: 6px;
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--text-tertiary);
}

.today-star {
  width: 18px;
  height: 18px;
  object-fit: contain;
}

.friend-grid {
  margin-top: 6px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.friend-address {
  margin-left: 6px;
  font-family: inherit;
  color: var(--text-tertiary);
}

.friend-time {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--border-light);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.74rem;
  color: var(--text-tertiary);
  line-height: 1.4;
}
</style>
