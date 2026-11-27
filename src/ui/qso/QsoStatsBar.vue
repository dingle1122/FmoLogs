<template>
  <div class="stats-bar">
    <div class="stat-card">
      <div class="stat-label">{{ t('logs.stats.total') }}</div>
      <div class="stat-value">{{ formatNumber(stats?.totalCount ?? 0) }}</div>
    </div>
    <div class="stat-card stat-card-today">
      <div class="stat-label">{{ t('logs.stats.today') }}</div>
      <div class="stat-value">{{ formatNumber(stats?.todayCount ?? 0) }}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">{{ t('logs.stats.uniqueCallsigns') }}</div>
      <div class="stat-value">{{ formatNumber(stats?.uniqueCallsigns ?? 0) }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { QsoStatsSummary } from '@fmologs/qso-core'
import { t } from '@/i18n'
import { formatNumber } from '@/i18n/format'

defineProps<{
  stats: QsoStatsSummary | null
}>()
</script>

<style scoped>
.stats-bar {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.stat-card {
  flex: 1 1 140px;
  margin: 6px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
}

.stat-card-today {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
}

.stat-label {
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.stat-value {
  margin-top: 4px;
  font-size: 1.45rem;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-primary);
}

.stat-card-today .stat-value {
  color: var(--color-today-accent);
}
</style>
