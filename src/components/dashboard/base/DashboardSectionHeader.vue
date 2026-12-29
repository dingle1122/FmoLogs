<template>
  <h3 class="dashboard-section-header">
    <span class="panel-heading-main">
      <span>{{ title }}</span>
      <slot name="heading-extra" />
    </span>
    <span v-if="$slots.actions || editing" class="panel-header-right">
      <slot name="actions" />
      <span v-if="editing" class="panel-layout-actions">
        <button
          type="button"
          :title="t('dashboard.actions.moveUp')"
          :disabled="!canMoveUp"
          @click="emit('move-up')"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
        </button>
        <button
          type="button"
          :title="t('dashboard.actions.moveDown')"
          :disabled="!canMoveDown"
          @click="emit('move-down')"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <button type="button" :title="t('dashboard.actions.hide')" @click="emit('hide')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 3 21 21" />
            <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
            <path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1" />
            <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
          </svg>
        </button>
      </span>
    </span>
  </h3>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

withDefaults(
  defineProps<{
    title: string
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
  }>(),
  {
    editing: false,
    canMoveUp: false,
    canMoveDown: false
  }
)

const emit = defineEmits<{
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
}>()
</script>

<style scoped>
.dashboard-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
  flex-shrink: 0;
  margin: 0;
  padding: 0.8rem 1rem;
  color: var(--text-primary);
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0;
}

.panel-heading-main {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.panel-header-right {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  flex-shrink: 0;
}

.panel-layout-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.panel-layout-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
}

.panel-layout-actions button:disabled {
  cursor: default;
  opacity: 0.3;
}

.panel-layout-actions button svg {
  width: 1.12rem;
  height: 1.12rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

@media (hover: hover) and (pointer: fine) {
  .panel-layout-actions button:not(:disabled):hover {
    border-color: var(--border-secondary);
    background: transparent;
    color: var(--text-secondary);
  }
}
</style>
