<template>
  <header class="header">
    <div class="header-left">
      <img src="/vite.svg" alt="FMO Logs" class="header-logo" @click="$emit('open-nav-menu')" />
      <span class="header-divider"></span>
      <h1 class="header-title" :title="t('common.appName')" @click="$emit('open-nav-menu')">
        {{ t('common.appName') }}
      </h1>
      <div class="header-meta">
        <span class="total-logs">
          <strong>
            <img
              class="total-logs-star"
              src="/img/star_2b50.webp"
              :alt="t('logs.stats.todayLogsAlt')"
            />
            {{ todayLogs }}/{{ totalLogs }}
          </strong>
          <template v-if="uniqueCallsigns > 0">
            <span class="unique-count">{{
              t('logs.stats.peopleCount', { count: uniqueCallsigns })
            }}</span>
          </template>
        </span>
        <span
          v-if="currentStationName"
          class="station-tag"
          :title="t('realtime.station.current')"
          @click="$emit('open-channel-list')"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" class="station-icon">
            <path
              d="M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM20 3H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1zM7 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"
            />
          </svg>
          <marquee-scroll :text="currentStationName" :speed="35" class="station-name-scroller" />
        </span>
      </div>
    </div>
    <nav class="header-nav">
      <router-link
        v-for="route in primaryNavRoutes"
        :key="route.path"
        :to="route.path"
        class="nav-tab"
        :title="t(route.titleKey)"
      >
        <span class="nav-tab-label">{{ t(route.titleKey) }}</span>
        <span v-if="route.type === 'messages' && hasUnreadMessages" class="unread-badge"></span>
      </router-link>
    </nav>
    <div class="header-actions">
      <router-link
        v-for="route in actionNavRoutes"
        :key="route.path"
        :to="route.path"
        class="icon-btn"
        :title="t(route.titleKey)"
      >
        <SvgIcon :name="route.icon" :size="22" />
        <span
          v-if="route.type === 'messages' && hasUnreadMessages"
          class="unread-badge icon-unread-badge"
        ></span>
      </router-link>
    </div>
  </header>
</template>

<script setup>
import { t } from '@/i18n'
import { useNavigation } from '@/bridge'
import MarqueeScroll from '../MarqueeScroll.vue'
import SvgIcon from '../common/SvgIcon.vue'

const { primaryNavRoutes, actionNavRoutes } = useNavigation()

defineProps({
  todayLogs: {
    type: Number,
    default: 0
  },
  totalLogs: {
    type: Number,
    default: 0
  },
  uniqueCallsigns: {
    type: Number,
    default: 0
  },
  dbLoaded: {
    type: Boolean,
    default: false
  },
  hasUnreadMessages: {
    type: Boolean,
    default: false
  },
  currentStationName: {
    type: String,
    default: ''
  }
})

defineEmits(['open-nav-menu', 'open-channel-list'])
</script>

<style scoped>
.header {
  flex-shrink: 0;
  z-index: 100;
  display: grid;
  grid-template-columns: minmax(0, max-content) minmax(24.1rem, 1fr) auto;
  align-items: center;
  column-gap: 1.25rem;
  padding: 0.75rem 1rem;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-light);
}

@supports not (display: grid) {
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .header-nav {
    flex: 1 1 auto;
  }
}

.header-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  row-gap: 0.25rem;
  min-width: 0;
}

.header-title {
  flex: 0 0 5.75rem;
  width: 5.75rem;
  margin-top: 0;
  margin-bottom: 0;
  font-size: 1.1rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: color 0.2s;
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
  width: 32px;
  height: 32px;
  object-fit: contain;
  flex-shrink: 0;
  cursor: pointer;
  transition: opacity 0.2s;
}

.header-logo:hover {
  opacity: 0.8;
}

.header-divider {
  display: none;
  width: 1px;
  height: 22px;
  background: var(--border-light);
  flex-shrink: 0;
}

.header-meta {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  max-width: 100%;
}

.total-logs {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 1.1rem;
  color: var(--text-secondary);
  min-width: max-content;
  white-space: nowrap;
}

.total-logs strong {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-weight: 600;
}

.total-logs-star {
  display: block;
  width: 1.3em;
  height: 1.3em;
  object-fit: contain;
}

.unique-count {
  font-weight: 600;
}

.station-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.2rem 0.6rem;
  background: var(--component-header-station-bg);
  border-radius: 12px;
  font-size: 0.85rem;
  color: var(--component-header-station-text);
  border: 1px solid var(--border-light);
  cursor: pointer;
  transition: all 0.2s;
  flex: 0 1 10rem;
  flex: 0 1 clamp(7.5rem, 16vw, 14rem);
  width: 10rem;
  width: clamp(7.5rem, 16vw, 14rem);
  min-width: 7.5rem;
  max-width: 14rem;
  overflow: hidden;
  position: relative;
}

.station-tag:hover {
  background: var(--component-header-station-hover-bg);
  border-color: var(--component-header-station-hover-border);
}

.station-icon {
  flex-shrink: 0;
  opacity: 0.8;
  z-index: 2;
  background: inherit;
  position: relative;
  padding-right: 2px;
}

/* 跑马灯滚动容器 */
.station-name-scroller {
  flex: 1;
  min-width: 0;
}

.callsign-icon {
  font-size: 1.2rem;
}

.header-nav {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  justify-self: flex-start;
  flex-shrink: 0;
}

.nav-tab {
  position: relative;
  flex: 0 0 5.75rem;
  width: 5.75rem;
  box-sizing: border-box;
  background: none;
  border: none;
  border-radius: 0;
  padding: 0.5rem 0.25rem;
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--text-secondary);
  cursor: pointer;
  transition: color 0.2s;
  font-family: inherit;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.nav-tab-label {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-tab::after {
  content: '';
  position: absolute;
  bottom: -0.75rem;
  left: 0.35rem;
  right: 0.35rem;
  height: 2px;
  background: var(--border-primary);
  opacity: 0.5;
  border-radius: 1px 1px 0 0;
  transition:
    background-color 0.2s,
    opacity 0.2s;
}

@media (hover: hover) {
  .nav-tab:hover:not(.disabled) {
    color: var(--component-header-nav-hover-text);
    background: none;
  }

  .nav-tab:hover:not(.disabled)::after {
    opacity: 0.85;
  }
}

.nav-tab.router-link-active {
  color: var(--component-header-nav-active-text);
}

.nav-tab.router-link-active::after {
  background: var(--component-header-nav-active-indicator);
  opacity: 1;
}

.nav-tab.disabled {
  color: var(--text-disabled);
  cursor: not-allowed;
  pointer-events: none;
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
  gap: 0.5rem;
  flex-shrink: 0;
  justify-self: end;
}

.icon-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.5rem;
  color: var(--text-secondary);
  border-radius: 4px;
  text-decoration: none;
}

.icon-btn.router-link-active {
  color: var(--component-header-nav-active-text);
}

.icon-unread-badge {
  top: 0.3rem;
  right: 0.3rem;
}

@media (hover: hover) {
  .icon-btn:hover {
    background: var(--bg-table-hover);
    color: var(--component-header-action-hover-text);
  }
}

@media (max-width: 980px) {
  .header {
    column-gap: 0.75rem;
  }

  .header-title {
    display: none;
  }

  .header-logo {
    display: block;
  }

  .header-divider {
    display: block;
  }

  .header-left {
    gap: 0.5rem;
    flex-wrap: nowrap;
  }

  .header-meta {
    flex-wrap: nowrap;
  }

  .total-logs {
    font-size: 0.95rem;
  }

  .station-tag {
    flex: 0 1 8.5rem;
    width: 8.5rem;
    min-width: 5.5rem;
    max-width: 9rem;
  }
}

@media (max-width: 860px) {
  .header {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .header-nav {
    display: none;
  }

  .header-left {
    flex-wrap: wrap;
  }

  .header-meta {
    flex-wrap: wrap;
  }
}

@media (max-width: 760px) {
  .header {
    padding: 0.5rem 0.75rem;
    column-gap: 0.75rem;
  }

  .header-left {
    gap: 0.5rem;
    flex: 1 1 auto;
  }

  .total-logs {
    font-size: 0.95rem;
  }

  .header-meta {
    flex: 0 1 auto;
    gap: 0.4rem;
  }

  .station-tag {
    flex-basis: 8.5rem;
    flex-basis: clamp(7rem, 28vw, 10rem);
    width: 8.5rem;
    width: clamp(7rem, 28vw, 10rem);
    min-width: 7rem;
    max-width: 10rem;
    justify-self: start;
    padding-inline: 0.5rem;
  }
}

@media (max-width: 480px) {
  .header-title {
    display: none;
  }

  .header-left {
    display: grid;
    grid-template-columns: 32px 1px minmax(0, 1fr);
    column-gap: 0.5rem;
    align-items: center;
  }

  .header-logo {
    grid-column: 1;
    grid-row: 1 / 3;
    align-self: center;
  }

  .header-divider {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: stretch;
    height: auto;
    min-height: 2.4rem;
  }

  .header-meta {
    display: grid;
    grid-column: 3;
    grid-row: 1 / 3;
    grid-template-columns: minmax(0, max-content);
    grid-template-rows: auto auto;
    row-gap: 0.18rem;
    min-width: 0;
  }

  .station-tag {
    width: min(100%, 10rem);
    min-width: 0;
    max-width: 10rem;
    justify-self: start;
    padding-block: 0.12rem;
    font-size: 0.78rem;
  }
}

@media (max-width: 360px) {
  .header {
    align-items: center;
  }

  .total-logs {
    min-width: 0;
    font-size: 0.88rem;
  }
}
</style>
