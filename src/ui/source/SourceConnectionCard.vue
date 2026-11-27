<template>
  <div class="source-card fmo-card" :class="{ 'source-card-primary': isPrimary }">
    <div class="source-card-head">
      <div class="source-title-wrap">
        <span class="source-name">{{ source.name }}</span>
        <span v-if="callsign" class="source-callsign">{{ callsign }}</span>
        <span class="source-type">{{ source.type.toUpperCase() }}</span>
      </div>
      <SourceStatusBadge :status="snapshot?.status || 'idle'" />
    </div>
    <div v-if="hostText" class="source-meta">{{ hostText }}</div>
    <div v-if="snapshot?.lastError" class="source-error">{{ snapshot.lastError }}</div>
    <div class="source-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ConnectionSnapshot, SourceConfig } from '@fmologs/qso-core'
import { extractSourceCallsign } from '@/bridge'
import SourceStatusBadge from './SourceStatusBadge.vue'

const props = defineProps<{
  source: SourceConfig
  snapshot?: ConnectionSnapshot
  isPrimary?: boolean
}>()

const callsign = computed(() => extractSourceCallsign(props.source))
const hostText = computed(() => {
  const host = props.source.config?.host
  const protocol = props.source.config?.protocol || 'http'
  return typeof host === 'string' && host ? `${protocol}://${host}` : ''
})
</script>

<style scoped>
.source-card {
  padding: 14px 16px;
  margin-bottom: 10px;
}

.source-card-primary {
  border-color: var(--component-settings-address-active-border);
  background: var(--component-settings-address-active-bg);
}

.source-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.source-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.source-name {
  font-weight: 600;
  font-size: 0.96rem;
  color: var(--text-primary);
}

.source-callsign {
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: 6px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.78rem;
  font-weight: 600;
  background: var(--component-settings-user-callsign-bg);
  color: var(--component-settings-user-callsign-text);
}

.source-type {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 0.7rem;
  background: var(--theme-surface-subtle);
  color: var(--text-tertiary);
}

.source-meta {
  margin-top: 6px;
  font-size: 0.8rem;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-secondary);
}

.source-error {
  margin-top: 6px;
  font-size: 0.78rem;
  color: var(--color-danger);
}

.source-actions {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}
</style>
