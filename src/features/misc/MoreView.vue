<template>
  <div class="more-view">
    <h2 class="page-title">{{ t('nav.more') }}</h2>

    <div class="more-list fmo-card">
      <router-link v-for="item in displayItems" :key="item.id" :to="item.path" class="more-item">
        <div class="more-left">
          <span class="more-icon">{{ item.icon }}</span>
          <span class="more-title">{{ t(item.titleKey) }}</span>
        </div>
        <span class="more-arrow">&rsaquo;</span>
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'

const { mobileOverflowItems, orderedItems } = useNavigation()

const displayItems = computed(() =>
  mobileOverflowItems.value.length > 0 ? mobileOverflowItems.value : orderedItems.value
)
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.more-list {
  padding: 8px;
}

.more-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-radius: 10px;
  margin-bottom: 4px;
  color: var(--text-primary);
  text-decoration: none;
  border: 1px solid transparent;
}

.more-item:hover {
  background: var(--component-more-item-hover-bg);
  border-color: var(--component-more-item-hover-border);
}

.more-left {
  display: flex;
  align-items: center;
}

.more-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--component-more-icon-bg);
  color: var(--component-more-icon-text);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.72rem;
  font-weight: 700;
  margin-right: 12px;
}

.more-title {
  font-size: 0.94rem;
  font-weight: 500;
}

.more-arrow {
  font-size: 1.2rem;
  color: var(--text-tertiary);
}
</style>
