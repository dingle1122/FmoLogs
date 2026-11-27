<template>
  <Teleport to="body">
    <div v-if="toasts.length > 0" class="toast-host" aria-live="polite">
      <div
        v-for="item in toasts"
        :key="item.id"
        class="toast-item"
        :class="`toast-${item.type}`"
        @click="removeToast(item.id)"
      >
        <span class="toast-text">{{ item.message }}</span>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useToast } from './useToast'

const { toasts, removeToast } = useToast()
</script>

<style scoped>
.toast-host {
  position: fixed;
  top: calc(16px + var(--safe-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  z-index: 2200;
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
  width: 92%;
  max-width: 420px;
}

.toast-item {
  pointer-events: auto;
  margin-bottom: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 0.875rem;
  font-weight: 500;
  box-shadow: 0 4px 16px var(--shadow-modal);
  border: 1px solid var(--border-primary);
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
  max-width: 100%;
  word-break: break-word;
}

.toast-success {
  background: var(--bg-success-light);
  border-color: var(--color-success-border);
  color: var(--color-success);
}

.toast-warning {
  background: var(--bg-warning-light);
  border-color: var(--color-warning-border);
  color: var(--color-warning);
}

.toast-error {
  background: var(--bg-error-light);
  border-color: var(--panel-error-border);
  color: var(--color-danger);
}

.toast-info {
  background: var(--panel-info-bg);
  border-color: var(--panel-info-border);
  color: var(--panel-info-text);
}
</style>
