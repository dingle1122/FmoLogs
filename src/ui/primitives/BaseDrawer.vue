<template>
  <Teleport to="body">
    <div v-if="visible" class="drawer-overlay" @click.self="emit('close')">
      <div class="drawer-panel" :class="`drawer-${placement}`" :style="panelStyle">
        <div class="drawer-header">
          <h3 class="drawer-title">{{ title }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.actions.close')"
            @click="emit('close')"
          >
            &times;
          </button>
        </div>
        <div class="drawer-body">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onUnmounted, toRef } from 'vue'
import { t } from '@/i18n'
import { useModalBackHandler } from './useModalBackHandler'

const props = withDefaults(
  defineProps<{
    visible: boolean
    title?: string
    placement?: 'right' | 'bottom'
    size?: string
    priority?: number
  }>(),
  {
    title: '',
    placement: 'right',
    size: '340px',
    priority: 60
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

const panelStyle = computed(() =>
  props.placement === 'bottom' ? { maxHeight: props.size } : { width: '90vw', maxWidth: props.size }
)
</script>

<style scoped>
.drawer-overlay {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1150;
  background: var(--overlay-bg);
  display: flex;
  justify-content: flex-end;
  align-items: stretch;
}

.drawer-panel {
  background: var(--bg-card);
  border-left: 1px solid var(--border-secondary);
  display: flex;
  flex-direction: column;
  box-shadow: var(--modal-surface-shadow);
  padding-top: var(--safe-inset-top, 0px);
  padding-bottom: var(--safe-inset-bottom, 0px);
}

.drawer-bottom {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  border-left: none;
  border-top: 1px solid var(--border-secondary);
  border-radius: 16px 16px 0 0;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-secondary);
}

.drawer-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-primary);
}

.drawer-body {
  padding: 14px 16px;
  overflow-y: auto;
  flex: 1;
}
</style>
