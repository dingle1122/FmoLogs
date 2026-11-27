<template>
  <button
    type="button"
    class="speaking-ticker"
    :class="{ active: Boolean(current) }"
    @click="emit('open-history')"
  >
    <span class="ticker-dot" :class="{ pulsing: Boolean(current) }"></span>
    <span v-if="current" class="ticker-content">
      <strong class="ticker-callsign">{{ current.callsign }}</strong>
      <span v-if="current.grid" class="ticker-meta">{{ current.grid }}</span>
      <span v-if="current.relayName" class="ticker-meta">{{ current.relayName }}</span>
    </span>
    <span v-else class="ticker-idle"> {{ t('realtime.speaking.idle') }} ({{ historyCount }}) </span>
  </button>
</template>

<script setup lang="ts">
import type { SpeakingHistoryItem } from '@fmologs/qso-core'
import { t } from '@/i18n'

defineProps<{
  current: SpeakingHistoryItem | null
  historyCount: number
}>()

const emit = defineEmits<{
  (e: 'open-history'): void
}>()
</script>

<style scoped>
.speaking-ticker {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-secondary);
  font-size: 0.82rem;
  cursor: pointer;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.speaking-ticker.active {
  background: var(--bg-speaking-bar);
  border-color: var(--border-speaking-bar);
  color: var(--color-speaking);
}

.ticker-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 7px;
  background: var(--text-disabled);
  flex-shrink: 0;
}

.ticker-dot.pulsing {
  background: var(--theme-success-strong);
}

.ticker-callsign {
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.ticker-meta {
  margin-left: 8px;
  font-size: 0.78rem;
  opacity: 0.85;
}
</style>
