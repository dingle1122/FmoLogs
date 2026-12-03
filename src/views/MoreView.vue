<template>
  <div class="more-view">
    <div class="menu-list">
      <router-link
        v-for="route in moreNavRoutes"
        :key="route.path"
        :to="route.path"
        class="menu-item"
      >
        <div class="menu-icon">
          <SvgIcon :name="route.icon" :size="20" />
        </div>
        <div class="menu-content">
          <div class="menu-label" :title="t(route.titleKey)">{{ t(route.titleKey) }}</div>
          <div v-if="route.descKey" class="menu-desc" :title="t(route.descKey)">
            {{ t(route.descKey) }}
          </div>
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
</template>

<script setup>
import { t } from '@/i18n'
import { useNavigation } from '@/bridge'
import SvgIcon from '../components/common/SvgIcon.vue'

const { moreNavRoutes } = useNavigation()
</script>

<style scoped>
.more-view {
  height: 100%;
  overflow-y: auto;
  padding: 1.5rem;
}

.menu-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  grid-auto-rows: 1fr;
  gap: 1rem;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 1rem;
  box-sizing: border-box;
  height: 96px;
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
}

.menu-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.menu-label {
  font-size: 1rem;
  font-weight: 500;
  line-height: 1.4;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.menu-desc {
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--text-tertiary);
  letter-spacing: 0.02em;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-word;
  max-height: 2.8em;
}

.menu-arrow {
  width: 18px;
  height: 18px;
  color: var(--text-disabled);
  flex-shrink: 0;
  transition: color 0.2s;
}

@media (hover: hover) and (pointer: fine) {
  .menu-item:hover {
    border-color: var(--component-more-item-hover-border);
    background: var(--component-more-item-hover-bg);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px var(--shadow-card);
  }

  .menu-item:hover .menu-arrow {
    color: var(--component-more-arrow-hover-text);
  }
}

/* 移动端适配 */
@media (max-width: 760px) {
  .more-view {
    padding: 1rem;
  }

  .menu-list {
    grid-template-columns: 1fr;
  }

  .menu-item {
    height: 88px;
    padding: 0.875rem 1rem;
  }

  .menu-icon {
    width: 36px;
    height: 36px;
  }
}
</style>
