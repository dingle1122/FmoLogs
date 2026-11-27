<template>
  <nav class="mobile-nav">
    <router-link v-for="item in mobilePrimaryItems" :key="item.id" :to="item.path" class="nav-tab">
      <SvgIcon :name="item.icon" :size="20" class="nav-icon" />
      <span class="nav-label">{{ t(item.titleKey) }}</span>
      <span v-if="item.id === 'messages' && hasUnreadMessages" class="mobile-unread-badge"></span>
    </router-link>
    <router-link to="/more" class="nav-tab">
      <SvgIcon name="more" :size="20" class="nav-icon" />
      <span class="nav-label">{{ t('nav.more') }}</span>
    </router-link>
  </nav>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { SvgIcon } from '@/ui/primitives'

withDefaults(
  defineProps<{
    hasUnreadMessages?: boolean
  }>(),
  {
    hasUnreadMessages: false
  }
)

const { mobilePrimaryItems } = useNavigation()
</script>

<style scoped>
.mobile-nav {
  display: none;
  flex-shrink: 0;
  background: var(--bg-header);
  border-top: 1px solid var(--border-light);
  padding: 0.25rem 0;
  padding-bottom: calc(0.25rem + var(--safe-inset-bottom, 0px));
  justify-content: space-around;
  z-index: 200;
}

.mobile-nav .nav-tab {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: none;
  border: none;
  border-radius: 0;
  padding: 0.25rem 0.6rem;
  color: var(--text-tertiary);
  cursor: pointer;
  transition: color 0.2s;
  font-family: inherit;
  text-decoration: none;
}

.mobile-nav .nav-tab.router-link-active {
  color: var(--component-mobile-nav-active-text);
}

.nav-icon {
  color: currentColor;
  margin-bottom: 0.15rem;
}

.nav-label {
  font-size: 0.7rem;
  line-height: 1;
}

@media (max-width: 760px) {
  .mobile-nav {
    display: flex;
  }

  .mobile-unread-badge {
    position: absolute;
    top: 0.2rem;
    right: calc(50% - 1.15rem);
    width: 7px;
    height: 7px;
    background: var(--brand-danger-strong);
    border-radius: 50%;
    border: 1.5px solid var(--bg-header, var(--bg-page));
  }
}
</style>
