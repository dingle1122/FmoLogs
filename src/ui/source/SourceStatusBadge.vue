<template>
  <span class="status-badge" :class="`status-${status}`">
    <span class="status-dot"></span>
    <span>{{ statusLabel }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ConnectionStatus } from '@fmologs/qso-core'
import { t } from '@/i18n'

const props = withDefaults(
  defineProps<{
    status?: ConnectionStatus
  }>(),
  {
    status: 'idle'
  }
)

const statusLabel = computed(() => t(`common.status.${props.status}`))
</script>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 500;
  border: 1px solid var(--status-neutral-border);
  background: var(--status-neutral-bg);
  color: var(--status-neutral-text);
  white-space: nowrap;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 5px;
  background: var(--text-tertiary);
}

.status-connected {
  background: var(--status-success-bg);
  border-color: var(--status-success-border);
  color: var(--status-success-text);
}
.status-connected .status-dot {
  background: var(--theme-success-strong);
}

.status-connecting,
.status-reconnecting {
  background: var(--status-warning-bg);
  border-color: var(--status-warning-border);
  color: var(--status-warning-text);
}
.status-connecting .status-dot,
.status-reconnecting .status-dot {
  background: var(--theme-warning-gold);
}

.status-error {
  background: var(--status-danger-bg);
  border-color: var(--status-danger-border);
  color: var(--status-danger-text);
}
.status-error .status-dot {
  background: var(--theme-danger-strong);
}
</style>
