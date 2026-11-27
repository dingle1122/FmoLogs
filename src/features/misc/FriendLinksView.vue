<template>
  <div class="friend-links-view">
    <h2 class="page-title">{{ t('misc.friendLinks.title') }}</h2>

    <div class="links-card-grid">
      <div v-for="link in links" :key="link.id" class="link-col">
        <a
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          class="link-card fmo-card"
          :title="link.description"
        >
          <div class="link-icon">
            <img
              v-if="link.icon.type === 'url'"
              :src="link.icon.content"
              :alt="link.name"
              class="icon-img"
            />
            <span v-else class="icon-emoji">{{ link.icon.content }}</span>
          </div>
          <div class="link-info">
            <div class="link-name">{{ link.name }}</div>
            <div class="link-url">{{ link.displayUrl }}</div>
            <div v-if="link.description" class="link-desc">{{ link.description }}</div>
          </div>
        </a>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

interface FriendLinkItem {
  id: string
  name: string
  url: string
  displayUrl: string
  description?: string
  icon: { type: 'emoji' | 'url'; content: string }
}

const links: FriendLinkItem[] = [
  {
    id: 'fmo-map',
    name: 'FMO Map',
    url: 'https://map.fmo.net.cn/',
    displayUrl: 'map.fmo.net.cn',
    icon: { type: 'emoji', content: '🗺️' }
  },
  {
    id: 'fmodeck',
    name: 'FMODECK',
    url: 'https://fmologs.wh0am1i.com/logs',
    displayUrl: 'fmologs.wh0am1i.com',
    icon: { type: 'url', content: 'https://fmologs.wh0am1i.com/icon.svg' }
  },
  {
    id: 'fmo-dashboard',
    name: 'FMO Dashboard',
    url: 'https://fmo.bh1jss.net/v2',
    displayUrl: 'fmo.bh1jss.net',
    icon: { type: 'url', content: 'https://cdn.lzyike.cn/fmoLogs/icon/fmo-dashboard.png' }
  },
  {
    id: 'fmo-docs',
    name: 'FMO Docs',
    url: 'https://bg5esn.com/docs/fmo-user-shares/',
    displayUrl: 'bg5esn.com',
    icon: { type: 'emoji', content: '📖' }
  },
  {
    id: 'bg5esn',
    name: 'BG5ESN',
    url: 'https://bg5esn.com/',
    displayUrl: 'bg5esn.com',
    icon: { type: 'emoji', content: '⚓' }
  },
  {
    id: 'fmoc',
    name: 'FMOC',
    url: 'http://fmo.bg5eit.cn/',
    displayUrl: 'fmo.bg5eit.cn',
    icon: { type: 'emoji', content: '📻' }
  }
]
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.links-card-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.link-col {
  width: 33.3333%;
  padding: 6px;
}

@media (max-width: 960px) {
  .link-col {
    width: 50%;
  }
}

@media (max-width: 640px) {
  .link-col {
    width: 100%;
  }
}

.link-card {
  display: flex;
  align-items: center;
  padding: 14px 16px;
  color: var(--text-primary);
  text-decoration: none;
  height: 100%;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.link-card:hover {
  border-color: var(--theme-accent-primary);
  box-shadow: 0 4px 12px var(--shadow-card);
}

.link-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--theme-surface-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 12px;
  overflow: hidden;
}

.icon-img {
  width: 32px;
  height: 32px;
  object-fit: contain;
}

.icon-emoji {
  font-size: 1.5rem;
}

.link-info {
  flex: 1;
  min-width: 0;
}

.link-name {
  font-weight: 600;
  font-size: 0.96rem;
}

.link-url {
  margin-top: 2px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.78rem;
  color: var(--theme-accent-primary);
}

.link-desc {
  margin-top: 4px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}
</style>
