<template>
  <button
    type="button"
    class="callsign-badge"
    :class="{ 'callsign-badge-highlight': highlight }"
    @click="emit('select', callsign)"
  >
    {{ callsign }}
  </button>
</template>

<script setup lang="ts">
defineProps<{
  callsign: string
  highlight?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', callsign: string): void
}>()
</script>

<style scoped>
.callsign-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.callsign-badge:hover {
  border-color: var(--theme-accent-primary);
  background: var(--theme-surface-accent-soft);
  color: var(--theme-accent-primary);
}

.callsign-badge-highlight {
  background: var(--bg-today-card);
  border-color: var(--border-today-card);
  color: var(--color-today-accent);
}
</style>
