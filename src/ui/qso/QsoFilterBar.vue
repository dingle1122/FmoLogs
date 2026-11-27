<template>
  <div class="filter-bar fmo-card">
    <div class="filter-row">
      <div class="filter-search">
        <input
          type="text"
          class="fmo-input"
          :value="keyword"
          :placeholder="t('logs.filters.keywordPlaceholder')"
          @input="emit('update:keyword', ($event.target as HTMLInputElement).value)"
          @keyup.enter="emit('search')"
        />
      </div>
      <div class="filter-dates">
        <BaseDatePicker
          :model-value="startUtcDate"
          @update:model-value="emit('update:startUtcDate', $event)"
        />
        <span class="date-sep">~</span>
        <BaseDatePicker
          :model-value="endUtcDate"
          @update:model-value="emit('update:endUtcDate', $event)"
        />
      </div>
      <div class="filter-btns">
        <button type="button" class="fmo-btn fmo-btn-primary" @click="emit('search')">
          {{ t('common.actions.search') }}
        </button>
        <button type="button" class="fmo-btn filter-clear-btn" @click="emit('reset')">
          {{ t('common.actions.clear') }}
        </button>
      </div>
    </div>

    <div class="preset-chips">
      <button
        v-for="preset in presets"
        :key="preset.id"
        type="button"
        class="preset-chip"
        :class="{ active: activePreset === preset.id }"
        @click="selectPreset(preset.id)"
      >
        {{ t(preset.labelKey) }}
      </button>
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
</script>

<style scoped>
.filter-bar {
  padding: 12px 14px;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin: -4px;
}

.filter-search {
  flex: 1 1 200px;
  margin: 4px;
}

.filter-dates {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin: 4px;
}

.date-sep {
  margin: 0 6px;
  color: var(--text-tertiary);
}

.filter-btns {
  display: flex;
  align-items: center;
  margin: 4px;
}

.filter-clear-btn {
  margin-left: 8px;
}

.preset-chips {
  display: flex;
  flex-wrap: wrap;
  margin-top: 10px;
  margin-left: -3px;
  margin-right: -3px;
}

.preset-chip {
  margin: 3px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border-primary);
  background: var(--filter-chip-bg);
  color: var(--filter-chip-text);
  font-size: 0.78rem;
  cursor: pointer;
  transition: all 0.15s;
}

.preset-chip:hover {
  background: var(--filter-chip-hover-bg);
  color: var(--filter-chip-hover-text);
}

.preset-chip.active {
  background: var(--filter-chip-active-bg);
  color: var(--filter-chip-active-text);
  border-color: var(--filter-chip-active-bg);
}
</style>
