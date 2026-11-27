<template>
  <BaseModal
    :visible="state.visible"
    :title="state.title || t('common.actions.confirm')"
    :priority="1"
    max-width="400px"
    @close="resolveConfirm(false)"
  >
    <p class="confirm-message">{{ state.message }}</p>
    <template #footer>
      <div class="confirm-footer">
        <button type="button" class="fmo-btn" @click="resolveConfirm(false)">
          {{ state.cancelText || t('common.actions.cancel') }}
        </button>
        <button
          type="button"
          class="fmo-btn confirm-ok-btn"
          :class="state.danger ? 'fmo-btn-danger' : 'fmo-btn-primary'"
          @click="resolveConfirm(true)"
        >
          {{ state.confirmText || t('common.actions.confirm') }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import BaseModal from './BaseModal.vue'
import { useConfirm } from './useConfirm'

const { state, resolveConfirm } = useConfirm()
</script>

<style scoped>
.confirm-message {
  margin: 0;
  font-size: 0.925rem;
  color: var(--text-secondary);
  white-space: pre-wrap;
  line-height: 1.6;
}

.confirm-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
}

.confirm-ok-btn {
  margin-left: 10px;
}
</style>
