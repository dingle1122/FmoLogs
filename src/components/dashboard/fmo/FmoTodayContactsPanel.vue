<template>
  <section class="today-contact-panel">
    <DashboardSectionHeader
      :title="t('dashboard.panels.todayContacts')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    />

    <DashboardCardGrid
      grid-class="contact-list"
      :empty="records.length === 0"
      :empty-title="t('dashboard.empty.todayTitle')"
      :empty-description="t('dashboard.empty.todayDesc')"
    >
      <DashboardRecordCard
        v-for="(record, index) in records"
        :key="record.key"
        variant="contact"
        :callsign="record.callsign"
        :count-text="`x${record.count}`"
        :watermark-index="index + 1"
        @select="emit('select', record.callsign)"
      >
        <template #meta>
          <div class="contact-meta">
            <span class="contact-service">{{ record.serviceName }}</span>
            <span class="contact-address">{{ record.address }}</span>
          </div>
        </template>
        <template #footer>
          <span class="contact-time-summary">{{ record.timeText }}</span>
        </template>
      </DashboardRecordCard>
    </DashboardCardGrid>
  </section>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import DashboardSectionHeader from '../base/DashboardSectionHeader.vue'
import DashboardCardGrid from '../base/DashboardCardGrid.vue'
import DashboardRecordCard from '../base/DashboardRecordCard.vue'

export interface TodayContactCardItem {
  key: string
  callsign: string
  count: number
  serviceName: string
  address: string
  timeText: string
}

withDefaults(
  defineProps<{
    records: TodayContactCardItem[]
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
  }>(),
  {
    editing: false,
    canMoveUp: false,
    canMoveDown: false
  }
)

const emit = defineEmits<{
  (e: 'select', callsign: string): void
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
}>()
</script>

<style scoped>
.today-contact-panel {
  flex-shrink: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}

.contact-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 3 + 0.2rem);
  margin-top: 0;
  font-size: 0.78rem;
  line-height: 1.25;
  overflow: hidden;
}

.contact-service {
  display: block;
  width: 100%;
  max-width: 100%;
  padding: 0;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
}

.contact-address {
  display: -webkit-box;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 2);
  max-width: 100%;
  color: var(--text-tertiary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.contact-time-summary {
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
</style>
