<template>
  <div>
    <div v-if="syncMessage" class="auto-sync-hint">
      {{ syncMessage }}
    </div>
    <div v-if="loading" class="loading">
      <slot name="loading">{{ t('common.status.loading') }}</slot>
    </div>
    <div v-if="error" class="error">
      {{ error }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps<{
  syncMessage?: string
  loading?: boolean
  error?: string
}>()
</script>

<style scoped>
.auto-sync-hint {
  background: var(--bg-success-light);
  color: var(--color-success);
  padding: 8px 16px;
  border-radius: 4px;
  margin-bottom: 10px;
  border: 1px solid var(--color-success-border);
  font-size: 14px;
  animation: slideDown 0.3s ease-out;
}

@keyframes slideDown {
  from {
    transform: translateY(-10px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.loading {
  text-align: center;
  padding: 2rem;
  color: var(--text-secondary);
}

.error {
  padding: 1rem;
  background: var(--bg-error-light);
  color: var(--color-danger);
  border-radius: 4px;
  margin-bottom: 1rem;
}
</style>
