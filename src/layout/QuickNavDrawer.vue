<template>
  <BaseDrawer :visible="visible" :title="t('nav.more')" @close="emit('close')">
    <div class="quick-nav-grid">
      <router-link
        v-for="item in orderedItems"
        :key="item.id"
        :to="item.path"
        class="quick-nav-item"
        active-class="active"
        @click="emit('close')"
      >
        <span class="quick-nav-badge">{{ item.icon }}</span>
        <span class="quick-nav-text">{{ t(item.titleKey) }}</span>
      </router-link>
    </div>
  </BaseDrawer>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import BaseDrawer from '@/ui/primitives/BaseDrawer.vue'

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
  margin: -4px;
}

.quick-nav-item {
  width: calc(50% - 8px);
  margin: 4px;
  padding: 12px 10px;
  border-radius: 10px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  text-decoration: none;
}

.quick-nav-item:hover {
  border-color: var(--component-quick-nav-item-hover-border);
}

.quick-nav-item.active {
  background: var(--component-quick-nav-item-active-bg);
  border-color: var(--component-quick-nav-item-active-border);
  color: var(--component-quick-nav-item-active-text);
}

.quick-nav-badge {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--bg-card);
  margin-right: 8px;
}

.quick-nav-text {
  font-size: 0.86rem;
  font-weight: 500;
}
</style>
