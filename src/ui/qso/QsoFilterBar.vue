<template>
  <div class="query-section">
    <div class="filter-controls">
      <div class="search-box">
        <svg
          class="search-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <CallsignInput
          :model-value="searchKeyword"
          :placeholder="t('logs.columns.toCallsign')"
          @update:model-value="emit('update:searchKeyword', $event)"
        />
      </div>

      <div class="date-filter">
        <BaseDatePicker
          :model-value="filterDate"
          :placeholder="t('logs.filters.all')"
          @update:model-value="emit('update:filterDate', $event)"
        />
      </div>

      <div class="quick-filters">
        <button
          type="button"
          class="quick-filter-chip"
          :class="{ active: activeQuickFilter === 'today' }"
          :disabled="disabled"
          @click="emit('quick-filter', 'today')"
        >
          {{ t('logs.filters.today') }}
        </button>
        <button
          type="button"
          class="quick-filter-chip"
          :class="{ active: activeQuickFilter === 'week' }"
          :disabled="disabled"
          @click="emit('quick-filter', 'week')"
        >
          {{ t('logs.filters.last7days') }}
        </button>
        <button
          type="button"
          class="quick-filter-chip"
          :class="{ active: activeQuickFilter === 'month' }"
          :disabled="disabled"
          @click="emit('quick-filter', 'month')"
        >
          {{ t('logs.filters.thisMonth') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import BaseDatePicker from '@/ui/primitives/BaseDatePicker.vue'
import CallsignInput from '@/ui/primitives/CallsignInput.vue'

withDefaults(
  defineProps<{
    searchKeyword: string
    filterDate?: string
    activeQuickFilter?: '' | 'today' | 'week' | 'month'
    disabled?: boolean
  }>(),
  {
    filterDate: undefined,
    activeQuickFilter: '',
    disabled: false
  }
)

const emit = defineEmits<{
  (e: 'update:searchKeyword', value: string): void
  (e: 'update:filterDate', value: string | undefined): void
  (e: 'quick-filter', value: 'today' | 'week' | 'month'): void
}>()
</script>

<style scoped>
.query-section {
  margin-bottom: 0;
  flex-shrink: 0;
  background: var(--filter-panel-bg);
  border: 1px solid var(--filter-panel-border);
  border-radius: 8px;
  padding: 0.65rem 0.9rem;
  margin-top: 0.5rem;
}

.filter-controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
}

.search-box {
  display: flex;
  align-items: center;
  position: relative;
  margin-right: 0.65rem;
}

.search-icon {
  position: absolute;
  left: 0.55rem;
  top: 50%;
  transform: translateY(-50%);
  width: 14px;
  height: 14px;
  color: var(--text-tertiary);
  pointer-events: none;
  z-index: 1;
}

.search-box :deep(input) {
  padding: 0.4rem 0.8rem 0.4rem 1.8rem;
  border: 1px solid var(--filter-control-border);
  border-radius: 6px;
  font-size: 0.9rem;
  width: 145px;
  height: 32px;
  box-sizing: border-box;
  background: var(--filter-control-bg);
  color: var(--text-primary);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.search-box :deep(input:focus) {
  outline: none;
  border-color: var(--filter-control-hover-border);
  box-shadow: 0 0 0 2px var(--shadow-primary);
}

.date-filter {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  margin-right: 0.65rem;
}

.quick-filters {
  display: flex;
  align-items: center;
}

.quick-filter-chip {
  padding: 0.25rem 0.6rem;
  margin-left: 0.35rem;
  font-size: 0.8rem;
  border: 1px solid var(--filter-control-border);
  border-radius: 14px;
  background: var(--filter-chip-bg);
  color: var(--filter-chip-text);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
  font-family: inherit;
  line-height: 1.5;
}

.quick-filter-chip:first-child {
  margin-left: 0;
}

@media (hover: hover) {
  .quick-filter-chip:hover:not(:disabled) {
    border-color: var(--filter-control-hover-border);
    color: var(--filter-chip-hover-text);
    background: var(--filter-chip-hover-bg);
  }
}

.quick-filter-chip.active {
  background: var(--filter-chip-active-bg);
  color: var(--filter-chip-active-text);
  border-color: var(--filter-chip-active-bg);
}

.quick-filter-chip:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 760px) {
  .query-section {
    border-radius: 6px;
    padding: 0.5rem 0.65rem;
    margin-top: 0.25rem;
  }

  .quick-filters {
    display: none;
  }

  .search-box {
    flex: 1;
    min-width: 0;
    margin-right: 0.5rem;
  }

  .search-box :deep(input) {
    width: 100%;
    font-size: 0.85rem;
  }

  .date-filter {
    flex: 1;
    min-width: 0;
    margin-right: 0;
  }
}
</style>
