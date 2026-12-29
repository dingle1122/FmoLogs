<template>
  <section class="today-contact-panel">
    <DashboardSectionHeader
      :title="t('passport.tabs.stamps')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    >
      <template #heading-extra>
        <span v-if="totalCount > 0" class="panel-heading-count">
          {{ filteredCount }} / {{ totalHits }}
        </span>
      </template>

      <template #actions>
        <button type="button" class="panel-action-btn" :disabled="loading" @click="emit('refresh')">
          {{
            loading
              ? progress.total > 0
                ? t('passport.stamps.loading', {
                    current: progress.current,
                    total: progress.total
                  })
                : t('common.status.loading')
              : t('passport.stamps.refresh')
          }}
        </button>
        <button
          type="button"
          class="panel-action-btn"
          :disabled="filteredCount === 0"
          @click="emit('export-csv')"
        >
          {{ t('passport.stamps.exportCsv') }}
        </button>
      </template>
    </DashboardSectionHeader>

    <div class="stamps-filter-bar">
      <div class="search-box">
        <input
          :value="search"
          type="text"
          class="panel-input search-input"
          :placeholder="t('passport.stamps.searchPlaceholder')"
          @input="emit('update:search', ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="search"
          type="button"
          class="search-clear-btn"
          :title="t('passport.stamps.clearSearch')"
          :aria-label="t('passport.stamps.clearSearch')"
          @click="emit('update:search', '')"
        >
          &times;
        </button>
      </div>
      <select
        :value="sort"
        class="panel-select"
        @change="emit('update:sort', ($event.target as HTMLSelectElement).value as StampSortKey)"
      >
        <option value="last">{{ t('passport.stamps.sortLast') }}</option>
        <option value="count">{{ t('passport.stamps.sortCount') }}</option>
        <option value="first">{{ t('passport.stamps.sortFirst') }}</option>
      </select>
    </div>

    <DashboardCardGrid
      grid-class="contact-list"
      :empty="displayedItems.length === 0"
      :empty-title="loading ? t('common.status.loading') : t('passport.stamps.empty')"
    >
      <DashboardRecordCard
        v-for="item in displayedItems"
        :key="item.callsign"
        variant="contact"
        :callsign="item.callsign"
        :count-text="`x${item.count}`"
        :keyboard-accessible="true"
        @select="emit('select', item.callsign)"
      >
        <template #watermark>
          <span class="contact-stamp-bg" aria-hidden="true">
            <PassportStampGraphic
              variant="card"
              :image-url="item.imageUrl"
              :shapes="item.shapes"
              :svg-layout="item.svgLayout"
              :lazy="true"
              @image-error="emit('image-error', item.callsign)"
            />
          </span>
        </template>

        <template #meta>
          <div class="contact-times-block">
            <div class="time-row">
              <span class="time-key">{{ t('logs.oldFriends.firstContact') }}</span>
              <span class="time-val">{{ item.firstDateText }}</span>
            </div>
            <div class="time-row">
              <span class="time-key">{{ t('logs.oldFriends.latestContact') }}</span>
              <span class="time-val">
                <span>{{ item.lastDateText }}</span>
                <span v-if="item.lastTimeText">{{ item.lastTimeText }}</span>
              </span>
            </div>
          </div>
        </template>
      </DashboardRecordCard>
    </DashboardCardGrid>

    <div v-if="remainingCount > 0" class="stamps-more-bar">
      <button type="button" class="panel-action-btn" @click="emit('load-more')">
        {{ t('passport.stamps.loadMore', { count: remainingCount }) }}
      </button>
      <button type="button" class="panel-action-btn" @click="emit('show-all')">
        {{ t('passport.stamps.showAll') }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import type { PassportStampSvgShape, PassportStampSvgTextLayout } from '@/utils/passportStampIcons'
import DashboardSectionHeader from '../base/DashboardSectionHeader.vue'
import DashboardCardGrid from '../base/DashboardCardGrid.vue'
import DashboardRecordCard from '../base/DashboardRecordCard.vue'
import PassportStampGraphic from './PassportStampGraphic.vue'

export type StampSortKey = 'last' | 'count' | 'first'

export interface PassportStampCardViewModel {
  callsign: string
  count: number
  firstDateText: string
  lastDateText: string
  lastTimeText: string
  imageUrl: string | null
  shapes: PassportStampSvgShape[]
  svgLayout: PassportStampSvgTextLayout
}

withDefaults(
  defineProps<{
    totalCount: number
    filteredCount: number
    totalHits: number
    displayedItems: PassportStampCardViewModel[]
    remainingCount: number
    loading: boolean
    progress: { current: number; total: number }
    search: string
    sort: StampSortKey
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
  (e: 'refresh'): void
  (e: 'export-csv'): void
  (e: 'update:search', val: string): void
  (e: 'update:sort', val: StampSortKey): void
  (e: 'select', callsign: string): void
  (e: 'image-error', callsign: string): void
  (e: 'load-more'): void
  (e: 'show-all'): void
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

.panel-heading-count {
  color: var(--text-tertiary);
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.panel-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 1.9rem;
  padding: 0.25rem 0.58rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.15s,
    color 0.15s,
    background 0.15s;
}

.panel-action-btn:disabled {
  cursor: default;
  opacity: 0.45;
}

@media (hover: hover) and (pointer: fine) {
  .panel-action-btn:not(:disabled):hover {
    border-color: var(--border-secondary);
    background: var(--bg-table-stripe);
    color: var(--text-primary);
  }
}

.stamps-filter-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding: 0 0.65rem 0.2rem;
}

.search-box {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.panel-input,
.panel-select {
  min-height: 1.9rem;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.82rem;
  line-height: 1.25;
  box-sizing: border-box;
}

.panel-select {
  background: var(--bg-card);
}

.panel-input:focus,
.panel-select:focus {
  outline: none;
}

.panel-input:focus-visible {
  border-color: var(--color-primary);
}

.search-input {
  width: 12.5rem;
  padding-right: 1.65rem;
}

.search-clear-btn {
  position: absolute;
  right: 0.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .search-clear-btn:hover {
    color: var(--text-primary);
    background: var(--dashboard-card-bg-hover);
  }
}

.contact-stamp-bg {
  position: absolute;
  right: 0.36rem;
  bottom: 0.24rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3.1rem;
  height: 3.1rem;
  opacity: 0.66;
  pointer-events: none;
  user-select: none;
  z-index: 0;
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.contact-times-block {
  margin-top: auto;
  font-size: 0.78rem;
  color: var(--text-tertiary);
  line-height: 1.3;
}

.contact-times-block .time-row {
  display: flex;
  align-items: flex-start;
  line-height: 1.35;
}

.contact-times-block .time-key {
  flex-shrink: 0;
}

.contact-times-block .time-val {
  display: flex;
  flex-direction: column;
  font-variant-numeric: tabular-nums;
  min-width: 0;
}

.stamps-more-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.25rem 0.65rem 0.55rem;
}

@media (max-width: 520px) {
  .stamps-filter-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .search-box,
  .search-input,
  .panel-select {
    width: 100%;
  }
}
</style>
