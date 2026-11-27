<template>
  <div class="links-view">
    <h2 class="page-title">{{ t('misc.friendLinks.title') }}</h2>

    <div class="links-grid">
      <a
        v-for="item in links"
        :key="item.id"
        :href="item.url"
        target="_blank"
        rel="noopener noreferrer"
        class="link-card fmo-card"
      >
        <div class="link-name">{{ item.name }}</div>
        <div class="link-url">{{ item.displayUrl }}</div>
        <div v-if="item.description" class="link-desc">{{ item.description }}</div>
      </a>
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
}

const links: FriendLinkItem[] = [
  {
    id: 'fmo-map',
    name: 'FMO Map',
    url: 'https://map.fmo.net.cn/',
    displayUrl: 'map.fmo.net.cn'
  },
  {
    id: 'fmodeck',
    name: 'FMODECK',
    url: 'https://fmologs.wh0am1i.com/logs',
    displayUrl: 'fmologs.wh0am1i.com'
  },
  {
    id: 'fmo-dashboard',
    name: 'FMO Dashboard',
    url: 'https://fmo.bh1jss.net/v2',
    displayUrl: 'fmo.bh1jss.net'
  },
  {
    id: 'fmo-docs',
    name: 'FMO Docs',
    url: 'https://bg5esn.com/docs/fmo-user-shares/',
    displayUrl: 'bg5esn.com'
  },
  {
    id: 'fmoc',
    name: 'FMOC',
    url: 'http://fmo.bg5eit.cn/',
    displayUrl: 'fmo.bg5eit.cn'
  }
]
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.links-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.link-card {
  flex: 1 1 240px;
  margin: 6px;
  padding: 14px 16px;
  display: block;
  color: var(--text-primary);
  text-decoration: none;
}

.link-card:hover {
  border-color: var(--theme-accent-primary);
}

.link-name {
  font-weight: 600;
  font-size: 0.98rem;
}

.link-url {
  margin-top: 4px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.8rem;
  color: var(--theme-accent-primary);
}

.link-desc {
  margin-top: 6px;
  font-size: 0.82rem;
  color: var(--text-secondary);
}
</style>
