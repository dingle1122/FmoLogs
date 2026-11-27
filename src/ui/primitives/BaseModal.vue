<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="modal-overlay-common"
      :style="{ '--modal-overlay-z-index': String(zIndex) }"
      @click.self="handleBackdropClick"
    >
      <div class="modal-panel-common base-modal-panel" :style="{ maxWidth }">
        <div v-if="title || $slots.header" class="base-modal-header">
          <slot name="header">
            <h3 class="base-modal-title">{{ title }}</h3>
          </slot>
          <button
            v-if="showClose"
            type="button"
            class="close-btn"
            :aria-label="t('common.actions.close')"
            @click="emit('close')"
          >
            &times;
          </button>
        </div>
        <div class="base-modal-body">
          <slot />
        </div>
        <div v-if="$slots.footer" class="base-modal-footer">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onUnmounted, toRef } from 'vue'
import { t } from '@/i18n'
import { useModalBackHandler } from './useModalBackHandler'

const props = withDefaults(
  defineProps<{
    visible: boolean
    title?: string
    maxWidth?: string
    closeOnBackdrop?: boolean
    showClose?: boolean
    priority?: number
    zIndex?: number
  }>(),
  {
    title: '',
    maxWidth: '560px',
    closeOnBackdrop: true,
    showClose: true,
    priority: 50,
    zIndex: 1100
  }
)

const emit = defineEmits<{
  (e: 'close'): void
}>()

const visibleRef = toRef(props, 'visible')
const { registerModal } = useModalBackHandler([visibleRef])
const unregister = registerModal(
  () => props.visible,
  () => emit('close'),
  props.priority
)

onUnmounted(() => {
  unregister()
})

function handleBackdropClick() {
  if (props.closeOnBackdrop) {
    emit('close')
  }
}
</script>

<style scoped>
.base-modal-panel {
  width: 100%;
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  border-radius: 14px;
  box-shadow: var(--modal-surface-shadow);
  overflow: hidden;
}

.base-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-secondary);
}

.base-modal-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--text-primary);
}

.base-modal-body {
  padding: 16px 18px;
  max-height: 75vh;
  overflow-y: auto;
}

.base-modal-footer {
  padding: 12px 18px;
  border-top: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
}
</style>
