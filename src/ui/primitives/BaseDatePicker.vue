<template>
  <div class="date-picker-wrap">
    <input
      type="date"
      class="fmo-input date-picker-input"
      :value="modelValue || ''"
      :placeholder="placeholder"
      @input="handleInput"
    />
    <button
      v-if="modelValue"
      type="button"
      class="date-clear-btn"
      :title="t('common.actions.clear')"
      @click="emit('update:modelValue', undefined)"
    >
      &times;
    </button>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps<{
  modelValue?: string
  placeholder?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | undefined): void
}>()

function handleInput(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim()
  emit('update:modelValue', val || undefined)
}
</script>

<style scoped>
.date-picker-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.date-picker-input {
  padding-right: 26px;
  min-width: 136px;
}

.date-clear-btn {
  position: absolute;
  right: 6px;
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 2px 4px;
}

.date-clear-btn:hover {
  color: var(--component-date-picker-clear-hover-text);
}
</style>
