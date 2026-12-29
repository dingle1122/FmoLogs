<template>
  <section class="history-panel">
    <DashboardSectionHeader
      :title="t('dashboard.panels.speakingHistory')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    />

    <DashboardCardGrid
      grid-class="history-list"
      :empty="items.length === 0"
      :empty-title="t('dashboard.empty.historyTitle')"
      :empty-description="t('dashboard.empty.historyDesc')"
    >
      <DashboardRecordCard
        v-for="(item, index) in items"
        :key="item.key"
        variant="history"
        :callsign="item.callsign"
        :count-text="item.countText"
        :self-label="item.isSelf ? t('dashboard.labels.self') : ''"
        :active="item.active"
        :is-self="item.isSelf"
        :allow-self-click="allowSelfClick"
        :interactive="item.interactive !== false"
        :watermark-index="index + 1"
        @select="emit('select', item.raw)"
      >
        <template #badge>
          <slot name="card-badge" :item="item" :index="index" />
        </template>
        <template #meta>
          <slot name="card-meta" :item="item" :index="index" />
        </template>
        <template #footer>
          <span class="history-time-summary" :class="{ on: item.active }">
            {{ item.summaryText }}
          </span>
        </template>
      </DashboardRecordCard>
    </DashboardCardGrid>
  </section>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import DashboardSectionHeader from './base/DashboardSectionHeader.vue'
import DashboardCardGrid from './base/DashboardCardGrid.vue'
import DashboardRecordCard from './base/DashboardRecordCard.vue'

export interface SpeakingHistoryCardItem {
  key: string
  callsign: string
  countText?: string
  active: boolean
  isSelf: boolean
  interactive?: boolean
  summaryText: string
  raw: any
}

withDefaults(
  defineProps<{
    items: SpeakingHistoryCardItem[]
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
    allowSelfClick?: boolean
  }>(),
  {
    editing: false,
    canMoveUp: false,
    canMoveDown: false,
    allowSelfClick: false
  }
)

const emit = defineEmits<{
  (e: 'select', raw: any): void
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
}>()
</script>

<style scoped>
.history-panel {
  flex-shrink: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}

.history-time-summary {
  display: block;
  width: 100%;
  overflow: hidden;
  color: var(--text-tertiary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-time-summary.on {
  color: var(--color-speaking);
  background: transparent;
}
</style>
