<template>
  <div class="pagination-bar">
    <span class="pagination-summary">
      {{ t('common.pagination.summary', { total, page, totalPages }) }}
    </span>
    <div class="pagination-actions">
      <button
        type="button"
        class="fmo-btn fmo-btn-sm"
        :disabled="page <= 1"
        @click="emit('update:page', page - 1)"
      >
        {{ t('common.pagination.prev') }}
      </button>
      <span class="pagination-page-num">{{ page }} / {{ totalPages }}</span>
      <button
        type="button"
        class="fmo-btn fmo-btn-sm"
        :disabled="page >= totalPages"
        @click="emit('update:page', page + 1)"
      >
        {{ t('common.pagination.next') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps<{
  page: number
  totalPages: number
  total: number
}>()

const emit = defineEmits<{
  (e: 'update:page', page: number): void
}>()
</script>

<style scoped>
.pagination-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  padding: 10px 4px;
}

.pagination-summary {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.pagination-actions {
  display: flex;
  align-items: center;
}

.pagination-page-num {
  margin: 0 10px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-primary);
}
</style>
