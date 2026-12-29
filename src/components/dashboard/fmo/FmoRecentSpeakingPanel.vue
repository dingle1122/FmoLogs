<template>
  <section class="event-strip-wrap">
    <DashboardSectionHeader
      :title="t('dashboard.panels.recentSpeaking')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    />

    <DashboardCardGrid
      grid-class="event-strip"
      :empty="events.length === 0"
      :empty-title="t('dashboard.empty.recentTitle')"
      :empty-description="t('dashboard.empty.recentDesc')"
    >
      <DashboardRecordCard
        v-for="(event, index) in events"
        :key="`${event.callsign}-${event.utcTime}-${index}`"
        variant="event"
        :callsign="event.callsign"
        :count-text="`x${event.count}`"
        :is-self="event.isSelf"
        :watermark-index="index + 1"
        @select="emit('select', event.callsign)"
      >
        <template #badge>
          <span v-if="!event.isSelf && event.todayContacted" class="event-contact-star">
            <img src="/img/star_2b50.webp" alt="" />
          </span>
        </template>
        <template #meta>
          <span class="event-address">{{ event.address }}</span>
          <span class="event-time">{{ event.timeText }}</span>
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

export interface RecentSpeakingEventItem {
  callsign: string
  utcTime: number
  count: number
  isSelf: boolean
  todayContacted: boolean
  address: string
  timeText: string
}

withDefaults(
  defineProps<{
    events: RecentSpeakingEventItem[]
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
.event-strip-wrap {
  flex-shrink: 0;
  min-width: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}

.event-contact-star {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 1.08rem;
  height: 1.08rem;
  pointer-events: none;
}

.event-contact-star img {
  display: block;
  width: 1.08rem;
  height: 1.08rem;
  object-fit: contain;
}

.event-address {
  display: -webkit-box;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 2);
  margin-top: 0.18rem;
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

.event-time {
  display: block;
  margin-top: 0.12rem;
  color: var(--text-tertiary);
  font-size: 0.82rem;
}
</style>
