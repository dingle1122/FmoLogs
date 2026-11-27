<template>
  <Teleport to="body">
    <div v-if="visible" class="modal-overlay" @click.self="emit('close')">
      <div class="modal modal-quick-nav">
        <div class="modal-header">
          <h3>{{ t('common.appName') }}</h3>
          <button type="button" class="close-btn" @click="emit('close')">&times;</button>
        </div>
        <div class="modal-body">
          <nav class="nav-list">
            <router-link
              v-for="item in orderedItems"
              :key="item.id"
              :to="item.path"
              class="nav-item"
              :class="{ active: currentRoute === item.path }"
              @click="emit('close')"
            >
              <SvgIcon :name="item.icon" :size="20" class="nav-icon" />
              <span class="nav-label">{{ t(item.titleKey) }}</span>
            </router-link>
          </nav>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onUnmounted, toRef } from 'vue'
import { useRoute } from 'vue-router'
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { SvgIcon, useModalBackHandler } from '@/ui/primitives'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const route = useRoute()
const { orderedItems } = useNavigation()
const currentRoute = computed(() => route.path)

const visibleRef = toRef(props, 'visible')
const { registerModal } = useModalBackHandler([visibleRef])
const unregister = registerModal(
  () => props.visible,
  () => emit('close'),
  60
)

onUnmounted(() => {
  unregister()
})
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--overlay-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1100;
}

.modal {
  background: var(--bg-card);
  border-radius: 8px;
  box-shadow: 0 4px 20px var(--shadow-modal);
}

.modal-quick-nav {
  width: 320px;
  max-width: 90%;
  max-height: calc(var(--vh, 1vh) * 70);
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem;
  border-bottom: 1px solid var(--border-light);
}

.modal-header h3 {
  margin: 0;
  font-size: 1.1rem;
}

.modal-body {
  padding: 1rem;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

.nav-list {
  display: flex;
  flex-direction: column;
}

.nav-item {
  display: flex;
  align-items: center;
  padding: 0.875rem 1rem;
  margin-bottom: 0.25rem;
  border-radius: 6px;
  text-decoration: none;
  color: var(--text-secondary);
  transition: all 0.2s;
  cursor: pointer;
  border: 1px solid var(--color-transparent);
}

@media (hover: hover) {
  .nav-item:hover {
    background: var(--bg-table-hover);
    border-color: var(--component-quick-nav-item-hover-border);
  }
}

.nav-item.active {
  background: var(--component-quick-nav-item-active-bg);
  color: var(--component-quick-nav-item-active-text);
  border-color: var(--component-quick-nav-item-active-border);
  font-weight: 500;
}

.nav-icon {
  flex-shrink: 0;
  color: var(--text-secondary);
  margin-right: 0.75rem;
}

.nav-item.active .nav-icon {
  color: var(--component-quick-nav-item-active-icon);
}

.nav-label {
  flex: 1;
  font-size: 0.95rem;
}

@media (max-width: 760px) {
  .modal-quick-nav {
    width: 280px;
  }

  .nav-item {
    padding: 0.75rem 0.875rem;
  }

  .nav-label {
    font-size: 0.9rem;
  }
}
</style>
