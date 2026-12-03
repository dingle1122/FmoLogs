<template>
  <div v-if="visible" class="modal-overlay" @click.self="$emit('close')">
    <div class="modal modal-quick-nav">
      <div class="modal-header">
        <h3>{{ t('settings.navigation.quickNavTitle') }}</h3>
        <button class="close-btn" @click="$emit('close')">&times;</button>
      </div>
      <div class="modal-body">
        <nav class="nav-list">
          <a
            v-for="item in orderedNavItems"
            :key="item.path"
            :href="router.resolve(item.path).href"
            class="nav-item"
            :class="{ active: currentRoute === item.path }"
            @click.prevent="handleNavClick(item)"
          >
            <SvgIcon :name="item.icon" :size="20" class="nav-icon" />
            <span class="nav-label">{{ t(item.titleKey) }}</span>
          </a>
        </nav>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { t } from '@/i18n'
import { useNavigation } from '@/bridge'
import { consumeModalHistory } from '../../../composables/useModalBackHandler'
import SvgIcon from '../../common/SvgIcon.vue'

const { orderedNavItems } = useNavigation()

defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  dbLoaded: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close'])

const route = useRoute()
const router = useRouter()

const currentRoute = computed(() => route.path)

function handleNavClick(routeItem) {
  if (!routeItem?.path || routeItem.path === route.path) {
    emit('close')
    return
  }
  const hasModalHistory =
    typeof history !== 'undefined' && history.state && history.state.modalOpen === true
  if (hasModalHistory) {
    consumeModalHistory()
    emit('close')
    void router.replace(routeItem.path)
  } else {
    emit('close')
    void router.push(routeItem.path)
  }
}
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
  padding: 1rem 1rem;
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
  gap: 0.25rem;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border-radius: 6px;
  text-decoration: none;
  color: var(--text-secondary);
  transition: all 0.2s;
  cursor: pointer;
  border: 1px solid var(--color-transparent);
}

@media (hover: hover) and (pointer: fine) {
  .nav-item:hover:not(.disabled) {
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

.nav-item.disabled {
  color: var(--text-disabled);
  cursor: not-allowed;
  opacity: 0.7;
  pointer-events: none;
}

.nav-icon {
  flex-shrink: 0;
  color: var(--text-secondary);
}

.nav-item.active .nav-icon {
  color: var(--component-quick-nav-item-active-icon);
}

.nav-label {
  flex: 1;
  font-size: 0.95rem;
}

.need-db-badge {
  font-size: 0.7rem;
  padding: 0.15rem 0.4rem;
  background: var(--bg-table-hover);
  color: var(--text-tertiary);
  border-radius: 3px;
  font-weight: 500;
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
