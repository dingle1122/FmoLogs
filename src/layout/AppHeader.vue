<template>
  <header class="app-header">
    <div class="header-top">
      <div class="header-left">
        <router-link to="/logs" class="brand-title">
          {{ t('common.appName') }}
        </router-link>
        <div class="header-ticker">
          <SpeakingTicker
            :current="currentPrimarySpeaking"
            :history-count="primaryHistory.length"
            @open-history="emit('open-speaking-history')"
          />
        </div>
      </div>

      <div class="header-right">
        <SourceSelector />
        <button
          type="button"
          class="fmo-btn fmo-btn-sm quick-nav-btn"
          @click="emit('open-quick-nav')"
        >
          {{ t('nav.more') }}
        </button>
      </div>
    </div>

    <nav class="desktop-nav">
      <router-link
        v-for="item in visibleItems"
        :key="item.id"
        :to="item.path"
        class="desktop-nav-link"
        active-class="active"
      >
        {{ t(item.titleKey) }}
      </router-link>
    </nav>
  </header>
</template>

<script setup lang="ts">
import { useRealtimeSpeaking } from '@/bridge'
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { SourceSelector, SpeakingTicker } from '@/ui/source'

const emit = defineEmits<{
  (e: 'open-quick-nav'): void
  (e: 'open-speaking-history'): void
}>()

const { visibleItems } = useNavigation()
const { currentPrimarySpeaking, primaryHistory } = useRealtimeSpeaking()
</script>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-secondary);
}

.header-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
}

.header-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}

.brand-title {
  font-size: 1.08rem;
  font-weight: 700;
  color: var(--text-primary);
  margin-right: 12px;
  white-space: nowrap;
}

.brand-title:hover {
  color: var(--component-header-title-hover);
}

.header-ticker {
  margin-top: 2px;
  margin-bottom: 2px;
}

.header-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.quick-nav-btn {
  margin-left: 8px;
}

.desktop-nav {
  display: flex;
  align-items: center;
  overflow-x: auto;
  padding: 0 12px;
  border-top: 1px solid var(--border-light);
}

.desktop-nav-link {
  padding: 8px 12px;
  font-size: 0.86rem;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
  border-bottom: 2px solid transparent;
}

.desktop-nav-link:hover {
  color: var(--component-header-nav-hover-text);
}

.desktop-nav-link.active {
  color: var(--component-header-nav-active-text);
  border-bottom-color: var(--component-header-nav-active-indicator);
}

@media screen and (max-width: 760px) {
  .desktop-nav {
    display: none;
  }
}
</style>
