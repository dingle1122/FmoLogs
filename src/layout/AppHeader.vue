<template>
  <header class="header">
    <div class="header-left">
      <img
        src="/vite.svg"
        :alt="t('common.appName')"
        class="header-logo"
        @click="emit('open-nav-menu')"
      />
      <span class="header-divider"></span>
      <h1 class="header-title" @click="emit('open-nav-menu')">{{ t('common.appName') }}</h1>
      <div class="header-meta">
        <span class="total-logs">
          <strong>
            <img class="total-logs-star" src="/img/star_2b50.webp" :alt="t('logs.stats.today')" />
            <span>{{ todayLogs }}/{{ totalLogs }}</span>
          </strong>
          <template v-if="uniqueCallsigns > 0">
            <span class="unique-count">({{ uniqueCallsigns }})</span>
          </template>
        </span>
        <span
          v-if="currentStationName"
          class="station-tag"
          :title="t('realtime.station.current')"
          @click="emit('open-channel-list')"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" class="station-icon">
            <path
              d="M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM20 3H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1zM7 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"
            />
          </svg>
          <MarqueeScroll :text="currentStationName" :speed="35" class="station-name-scroller" />
        </span>
      </div>
    </div>

    <nav class="header-nav">
      <router-link v-for="item in desktopBarItems" :key="item.id" :to="item.path" class="nav-tab">
        {{ t(item.titleKey) }}
        <span v-if="item.id === 'messages' && hasUnreadMessages" class="unread-badge"></span>
      </router-link>
    </nav>

    <div class="header-actions">
      <button
        type="button"
        class="icon-btn"
        :title="t('nav.dashboard')"
        @click="router.push('/dashboard')"
      >
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      </button>
      <button
        type="button"
        class="icon-btn"
        :title="t('nav.settings')"
        @click="router.push('/settings')"
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path
            d="M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"
          />
        </svg>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { MarqueeScroll } from '@/ui/primitives'

withDefaults(
  defineProps<{
    todayLogs?: number
    totalLogs?: number
    uniqueCallsigns?: number
    hasUnreadMessages?: boolean
    currentStationName?: string
  }>(),
  {
    todayLogs: 0,
    totalLogs: 0,
    uniqueCallsigns: 0,
    hasUnreadMessages: false,
    currentStationName: ''
  }
)

const emit = defineEmits<{
  (e: 'open-nav-menu'): void
  (e: 'open-channel-list'): void
}>()

const router = useRouter()
const { desktopBarItems } = useNavigation()
</script>

<style scoped>
.header {
  flex-shrink: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-light);
}

.header-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  margin-right: 1rem;
}

.header-title {
  flex: 0 0 auto;
  margin: 0 0.75rem 0 0;
  font-size: 1.1rem;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.2s;
  white-space: nowrap;
}

@media (hover: hover) {
  .header-title:hover {
    color: var(--component-header-title-hover);
  }

  .header-logo:hover {
    opacity: 0.8;
  }

  .station-tag:hover {
    background: var(--component-header-station-hover-bg);
    border-color: var(--component-header-station-hover-border);
  }
}

.header-logo {
  display: none;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  cursor: pointer;
  margin-right: 0.5rem;
  transition: opacity 0.2s;
}

.header-divider {
  display: none;
  width: 1px;
  height: 1.4rem;
  background: var(--border-primary);
  margin-right: 0.5rem;
  flex-shrink: 0;
}

.header-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}

.total-logs {
  display: inline-flex;
  align-items: center;
  font-size: 0.95rem;
  color: var(--text-secondary);
  margin-right: 0.65rem;
  white-space: nowrap;
}

.total-logs strong {
  display: inline-flex;
  align-items: center;
  font-weight: 600;
  color: var(--text-primary);
}

.total-logs-star {
  display: block;
  width: 1.3em;
  height: 1.3em;
  object-fit: contain;
  margin-right: 0.2rem;
}

.unique-count {
  font-weight: 600;
  margin-left: 0.2rem;
}

.station-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.6rem;
  background: var(--component-header-station-bg);
  border-radius: 12px;
  font-size: 0.85rem;
  color: var(--component-header-station-text);
  border: 1px solid var(--border-light);
  cursor: pointer;
  transition: all 0.2s;
  width: 10rem;
  min-width: 7.5rem;
  max-width: 14rem;
  overflow: hidden;
  position: relative;
}

.station-icon {
  flex-shrink: 0;
  opacity: 0.8;
  margin-right: 0.35rem;
}

.station-name-scroller {
  flex: 1;
  min-width: 0;
}

.header-nav {
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
}

.nav-tab {
  position: relative;
  background: none;
  border: none;
  border-radius: 0;
  padding: 0.5rem 0.9rem;
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--text-secondary);
  cursor: pointer;
  transition: color 0.2s;
  font-family: inherit;
  text-decoration: none;
  display: inline-block;
  white-space: nowrap;
}

@media (hover: hover) {
  .nav-tab:hover {
    color: var(--component-header-nav-hover-text);
    background: none;
  }
}

.nav-tab.router-link-active {
  color: var(--component-header-nav-active-text);
}

.nav-tab.router-link-active::after {
  content: '';
  position: absolute;
  bottom: -0.75rem;
  left: 0.5rem;
  right: 0.5rem;
  height: 2px;
  background: var(--component-header-nav-active-indicator);
  border-radius: 1px 1px 0 0;
}

.unread-badge {
  position: absolute;
  top: 0.35rem;
  right: 0.25rem;
  width: 7px;
  height: 7px;
  background: var(--brand-danger-strong);
  border-radius: 50%;
  border: 1.5px solid var(--bg-header, var(--bg-page));
}

.header-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.5rem;
  margin-left: 0.25rem;
  color: var(--text-secondary);
  border-radius: 4px;
  text-decoration: none;
}

@media (hover: hover) {
  .icon-btn:hover {
    background: var(--bg-table-hover);
    color: var(--component-header-action-hover-text);
  }
}

@media (max-width: 920px) {
  .header-title {
    display: none;
  }

  .header-logo {
    display: block;
  }

  .header-divider {
    display: block;
  }
}

@media (max-width: 760px) {
  .header {
    padding: 0.5rem 0.75rem;
  }

  .header-nav {
    display: none;
  }

  .header-left {
    flex: 1 1 auto;
    margin-right: 0.5rem;
  }

  .station-tag {
    width: 8.5rem;
    min-width: 6.5rem;
    max-width: 10rem;
    padding: 0.15rem 0.5rem;
  }
}
</style>
