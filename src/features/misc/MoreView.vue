<template>
  <div class="more-view">
    <div class="menu-list">
      <div v-for="item in displayItems" :key="item.id" class="menu-col">
        <router-link :to="item.path" class="menu-item">
          <div class="menu-icon">
            <SvgIcon :name="item.icon" :size="20" />
          </div>
          <div class="menu-content">
            <div class="menu-label">{{ t(item.titleKey) }}</div>
          </div>
          <svg
            class="menu-arrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </router-link>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { SvgIcon } from '@/ui/primitives'

const { mobileOverflowItems, orderedItems } = useNavigation()

const displayItems = computed(() =>
  mobileOverflowItems.value.length > 0 ? mobileOverflowItems.value : orderedItems.value
)
</script>

<style scoped>
.more-view {
  padding: 0.5rem;
}

.menu-list {
  display: flex;
  flex-wrap: wrap;
  margin: -8px;
}

.menu-col {
  width: 33.3333%;
  padding: 8px;
}

@media (max-width: 960px) {
  .menu-col {
    width: 50%;
  }
}

@media (max-width: 640px) {
  .menu-col {
    width: 100%;
  }
}

.menu-item {
  display: flex;
  align-items: center;
  padding: 1rem 1.25rem;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  text-decoration: none;
  color: var(--text-primary);
  transition: all 0.2s ease;
  cursor: pointer;
}

.menu-icon {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--component-more-icon-bg);
  color: var(--component-more-icon-text);
  border-radius: 10px;
  flex-shrink: 0;
  margin-right: 1rem;
}

.menu-content {
  flex: 1;
  min-width: 0;
}

.menu-label {
  font-size: 1rem;
  font-weight: 500;
  color: var(--text-primary);
}

.menu-arrow {
  width: 18px;
  height: 18px;
  color: var(--text-disabled);
  flex-shrink: 0;
  transition: color 0.2s;
}

@media (hover: hover) {
  .menu-item:hover {
    border-color: var(--component-more-item-hover-border);
    background: var(--component-more-item-hover-bg);
    box-shadow: 0 4px 12px var(--shadow-card);
  }

  .menu-item:hover .menu-arrow {
    color: var(--component-more-arrow-hover-text);
  }
}
</style>
