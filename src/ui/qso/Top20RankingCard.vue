<template>
  <div class="ranking-card fmo-card">
    <div v-if="items.length === 0" class="ranking-empty">{{ t('common.status.empty') }}</div>
    <div v-else class="ranking-list">
      <div
        v-for="(item, idx) in items"
        :key="item.callsign"
        class="ranking-row"
        :class="idx < 3 ? `rank-${idx + 1}` : ''"
        @click="emit('select', item.callsign)"
      >
        <span class="rank-num">#{{ idx + 1 }}</span>
        <span class="rank-callsign">{{ item.callsign }}</span>
        <span class="rank-count">{{ item.count }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { QsoStatsSummary } from '@fmologs/qso-core'
import { t } from '@/i18n'

defineProps<{
  items: QsoStatsSummary['top20']
}>()

const emit = defineEmits<{
  (e: 'select', callsign: string): void
}>()
</script>

<style scoped>
.ranking-card {
  padding: 12px;
}

.ranking-empty {
  padding: 24px 0;
  text-align: center;
  color: var(--text-tertiary);
}

.ranking-row {
  display: flex;
  align-items: center;
  padding: 9px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  cursor: pointer;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  transition: border-color 0.15s;
}

.ranking-row:hover {
  border-color: var(--theme-accent-primary);
}

.rank-1 {
  background: var(--bg-rank-1);
}
.rank-2 {
  background: var(--bg-rank-2);
}
.rank-3 {
  background: var(--bg-rank-3);
}

.rank-num {
  width: 36px;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-tertiary);
}

.rank-callsign {
  flex: 1;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-primary);
}

.rank-count {
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--theme-accent-primary);
}
</style>
