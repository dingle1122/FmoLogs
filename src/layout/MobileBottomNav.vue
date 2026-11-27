<template>
  <nav class="mobile-bottom-nav">
    <router-link
      v-for="item in mobilePrimaryItems"
      :key="item.id"
      :to="item.path"
      class="mobile-nav-item"
      active-class="active"
    >
      <span class="mobile-nav-icon">{{ item.icon }}</span>
      <span class="mobile-nav-label">{{ t(item.titleKey) }}</span>
    </router-link>
    <router-link to="/more" class="mobile-nav-item" active-class="active">
      <span class="mobile-nav-icon">...</span>
      <span class="mobile-nav-label">{{ t('nav.more') }}</span>
    </router-link>
  </nav>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'

const { mobilePrimaryItems } = useNavigation()
</script>

<style scoped>
.mobile-bottom-nav {
  display: none;
}

@media screen and (max-width: 760px) {
  .mobile-bottom-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 200;
    display: flex;
    align-items: stretch;
    background: var(--bg-header);
    border-top: 1px solid var(--border-secondary);
    padding-bottom: var(--safe-inset-bottom, 0px);
  }

  .mobile-nav-item {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 6px 4px;
    color: var(--text-secondary);
    font-size: 0.7rem;
    text-decoration: none;
  }

  .mobile-nav-item.active {
    color: var(--component-mobile-nav-active-text);
    font-weight: 600;
  }

  .mobile-nav-icon {
    font-family: 'IntelOneMono', ui-monospace, monospace;
    font-size: 0.68rem;
    font-weight: 700;
    margin-bottom: 2px;
  }

  .mobile-nav-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
}
</style>
