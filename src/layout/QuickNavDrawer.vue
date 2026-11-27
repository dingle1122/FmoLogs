<template>
  <BaseModal
    :visible="visible"
    :title="t('common.appName')"
    max-width="420px"
    :priority="60"
    @close="emit('close')"
  >
    <div class="quick-nav-grid">
      <router-link
        v-for="item in orderedItems"
        :key="item.id"
        :to="item.path"
        class="quick-nav-item"
        active-class="active"
        @click="emit('close')"
      >
        <span class="quick-nav-icon">
          <SvgIcon :name="item.icon" :size="20" />
        </span>
        <span class="quick-nav-text">{{ t(item.titleKey) }}</span>
      </router-link>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { BaseModal, SvgIcon } from '@/ui/primitives'

defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { orderedItems } = useNavigation()
</script>

<style scoped>
.quick-nav-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -5px;
}

.quick-nav-item {
  width: calc(33.3333% - 10px);
  margin: 5px;
  padding: 12px 8px;
  border-radius: 10px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  transition: all 0.15s;
}

.quick-nav-item:hover {
  border-color: var(--component-quick-nav-item-hover-border);
}

.quick-nav-item.active {
  background: var(--component-quick-nav-item-active-bg);
  border-color: var(--component-quick-nav-item-active-border);
  color: var(--component-quick-nav-item-active-text);
}

.quick-nav-icon {
  margin-bottom: 6px;
  color: currentColor;
}

.quick-nav-text {
  font-size: 0.8rem;
  font-weight: 500;
  text-align: center;
}
</style>
