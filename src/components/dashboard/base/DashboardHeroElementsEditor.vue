<template>
  <div class="hero-elements-editor">
    <span>{{ t('dashboard.hero.cardTitle') }}</span>
    <label v-for="item in options" :key="item.id">
      <input
        type="checkbox"
        :checked="Boolean(modelValue[item.id])"
        @change="onToggle(item.id, $event)"
      />
      <span>{{ item.label }}</span>
    </label>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

export interface HeroElementOption {
  id: string
  label: string
}

defineProps<{
  options: HeroElementOption[]
  modelValue: Record<string, boolean>
}>()

const emit = defineEmits<{
  (e: 'toggle', id: string, visible: boolean): void
}>()

function onToggle(id: string, event: Event) {
  const checked = (event.target as HTMLInputElement | null)?.checked ?? false
  emit('toggle', id, checked)
}
</script>

<style scoped>
.hero-elements-editor {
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

.hero-elements-editor label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  min-height: 1.9rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  cursor: pointer;
}

.hero-elements-editor input {
  width: 0.9rem;
  height: 0.9rem;
  margin: 0;
  accent-color: var(--color-primary);
}
</style>
