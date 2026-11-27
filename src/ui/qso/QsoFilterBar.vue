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
        <input
          type="text"
          class="search-input"
          :value="keyword"
          :placeholder="t('logs.filters.keywordPlaceholder')"
          @input="emit('update:keyword', ($event.target as HTMLInputElement).value)"
          @keyup.enter="emit('search')"
        />
      </div>

      <div class="date-filter">
        <BaseDatePicker
          :model-value="startUtcDate"
          @update:model-value="emit('update:startUtcDate', $event)"
        />
        <span class="date-sep">-</span>
        <BaseDatePicker
          :model-value="endUtcDate"
          @update:model-value="emit('update:endUtcDate', $event)"
        />
      </div>

      <div class="quick-filters">
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          class="quick-filter-chip"
          :class="{ active: activePreset === preset.id }"
          @click="selectPreset(preset.id)"
        >
          {{ t(preset.labelKey) }}
        </button>
      </div>

      <div class="filter-actions">
        <button type="button" class="fmo-btn fmo-btn-sm fmo-btn-primary" @click="emit('search')">
          {{ t('common.actions.search') }}
        </button>
        <button type="button" class="fmo-btn fmo-btn-sm clear-btn" @click="onReset">
          {{ t('common.actions.clear') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { t } from '@/i18n'
import type { UtcDateRangePreset } from '@/bridge'
import BaseDatePicker from '@/ui/primitives/BaseDatePicker.vue'

defineProps<{
  keyword: string
  startUtcDate?: string
  endUtcDate?: string
}>()

const emit = defineEmits<{
  (e: 'update:keyword', value: string): void
  (e: 'update:startUtcDate', value: string | undefined): void
  (e: 'update:endUtcDate', value: string | undefined): void
  (e: 'preset', preset: UtcDateRangePreset): void
  (e: 'search'): void
  (e: 'reset'): void
}>()

const activePreset = ref<UtcDateRangePreset>('all')

const presets: Array<{ id: UtcDateRangePreset; labelKey: string }> = [
  { id: 'all', labelKey: 'logs.filters.all' },
  { id: 'today', labelKey: 'logs.filters.today' },
  { id: 'yesterday', labelKey: 'logs.filters.yesterday' },
  { id: 'last7days', labelKey: 'logs.filters.last7days' },
  { id: 'last30days', labelKey: 'logs.filters.last30days' },
  { id: 'thisMonth', labelKey: 'logs.filters.thisMonth' }
]

function selectPreset(id: UtcDateRangePreset) {
  activePreset.value = id
  emit('preset', id)
}

function onReset() {
  activePreset.value = 'all'
  emit('reset')
}
</script>

<style scoped>
.query-section {
  background: var(--filter-panel-bg);
  border: 1px solid var(--filter-panel-border);
  border-radius: 10px;
  padding: 0.7rem 0.9rem;
}

.filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin: -4px;
}

.search-box {
  position: relative;
  flex: 1 1 190px;
  max-width: 280px;
  margin: 4px;
}

.search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  width: 15px;
  height: 15px;
  color: var(--text-tertiary);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding: 0.42rem 0.7rem 0.42rem 2rem;
  border-radius: 8px;
  border: 1px solid var(--filter-control-border);
  background: var(--filter-control-bg);
  color: var(--text-primary);
  font-size: 0.86rem;
  outline: none;
}

.search-input:focus {
  border-color: var(--filter-control-hover-border);
}

.date-filter {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  margin: 4px;
}

.date-sep {
  margin: 0 4px;
  color: var(--text-tertiary);
}

.quick-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin: 4px;
}

.quick-filter-chip {
  margin: 2px 4px 2px 0;
  padding: 0.3rem 0.72rem;
  border-radius: 16px;
  border: 1px solid var(--border-primary);
  background: var(--filter-chip-bg);
  color: var(--filter-chip-text);
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.15s;
}

.quick-filter-chip:hover {
  background: var(--filter-chip-hover-bg);
  color: var(--filter-chip-hover-text);
}

.quick-filter-chip.active {
  background: var(--filter-chip-active-bg);
  color: var(--filter-chip-active-text);
  border-color: var(--filter-chip-active-bg);
}

.filter-actions {
  display: flex;
  align-items: center;
  margin: 4px;
}

.clear-btn {
  margin-left: 6px;
}
</style>
