<template>
  <div v-if="items.length > 0" class="hidden-panels">
    <span>{{ label }}</span>
    <button v-for="item in items" :key="item.id" type="button" @click="emit('restore', item.id)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      {{ item.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
export interface HiddenLayoutItem {
  id: string
  label: string
}

defineProps<{
  label: string
  items: HiddenLayoutItem[]
}>()

const emit = defineEmits<{
  (e: 'restore', id: string): void
}>()
</script>

<style scoped>
.hidden-panels {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.55rem 0.65rem;
  border: 1px dashed var(--border-light);
  border-radius: 6px;
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.hidden-panels button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  min-height: 1.9rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  font-size: 0.78rem;
  cursor: pointer;
}

.hidden-panels button svg {
  width: 1.12rem;
  height: 1.12rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

@media (hover: hover) and (pointer: fine) {
  .hidden-panels button:hover {
    border-color: var(--border-secondary);
    background: var(--bg-table-stripe);
    color: var(--text-primary);
  }
}
</style>
