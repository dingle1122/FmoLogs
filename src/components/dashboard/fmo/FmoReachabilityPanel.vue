<template>
  <section class="reachability-panel">
    <DashboardSectionHeader
      :title="t('dashboard.panels.reachabilityInfo')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    />

    <DashboardCardGrid v-if="cards.length > 0" grid-class="station-info-strip">
      <DashboardInfoCard
        v-for="(item, idx) in cards"
        :key="item.id"
        :icon="item.icon"
        :title="item.title"
        :aria-label="`${item.title}：${item.value}`"
        :value="item.value"
        :actionable="item.id === 'station'"
        :active="item.id === 'audio-control' && Boolean(item.active)"
        :editing="editing"
        :can-move-left="idx > 0"
        :can-move-right="idx < cards.length - 1"
        @click="item.id === 'station' && emit('open-channel-list')"
        @move-left="emit('move-card', item.id, -1)"
        @move-right="emit('move-card', item.id, 1)"
        @hide="emit('hide-card', item.id)"
      >
        <div v-if="item.id === 'coordinate'" class="coordinate-content">
          <div v-for="row in coordinateRows" :key="row.key" class="coordinate-row">
            <span>{{ row.integer }}</span>
            <i>.</i>
            <span>{{ row.fraction }}</span>
          </div>
        </div>

        <div v-else-if="item.id === 'radio-setup'" class="radio-setup-content">
          <div class="radio-setup-primary">
            <span>{{ radioFreqText }}</span>
            <i v-if="radioFreqText && radioHeightText" aria-hidden="true"></i>
            <span>{{ radioHeightText }}</span>
          </div>
          <div v-if="radioAntText" class="radio-setup-antenna">
            <span>{{ radioAntText }}</span>
          </div>
        </div>

        <div v-else-if="item.id === 'contact-stats'" class="contact-stats-content">
          <strong>{{ todayLogs }}/{{ totalLogs }}</strong>
          <span>{{ t('dashboard.labels.peopleCount', { count: uniqueCallsigns }) }}</span>
        </div>

        <div v-else-if="item.id === 'screen-mode'" class="screen-mode-content">
          <strong>
            <span>{{ screenModeText }}</span>
            <button
              type="button"
              :title="t('dashboard.screenMode.refreshTitle')"
              :disabled="screenModeLoading || screenModeSetting"
              @click="emit('refresh-screen-mode')"
            >
              {{ t('dashboard.screenMode.refresh') }}
            </button>
          </strong>
          <span class="screen-mode-actions">
            <button
              type="button"
              class="screen-mode-toggle"
              :disabled="screenModeLoading || screenModeSetting"
              @click="emit('toggle-screen-mode')"
            >
              {{ screenModeToggleText }}
            </button>
          </span>
        </div>

        <div v-else-if="item.id === 'audio-control'" class="audio-control-content">
          <div class="audio-control-main">
            <strong class="audio-control-status">{{ item.value }}</strong>
            <button
              type="button"
              class="audio-control-text"
              :class="{ playing: item.status === 'playing' }"
              :disabled="item.disabled"
              @click="emit('toggle-audio')"
            >
              {{ item.actionText }}
            </button>
          </div>
          <div class="audio-volume-row" :aria-label="t('dashboard.audio.currentVolume')">
            <span class="audio-volume-label">{{ t('dashboard.audio.volume') }}</span>
            <button
              type="button"
              class="audio-volume-text"
              :class="{ playing: item.status === 'playing' }"
              :disabled="item.volumeDownDisabled"
              :aria-label="t('dashboard.audio.volumeDown')"
              @click="emit('adjust-audio-volume', -5)"
            >
              -
            </button>
            <span class="audio-volume-value">{{ item.volumeText }}</span>
            <button
              type="button"
              class="audio-volume-text"
              :class="{ playing: item.status === 'playing' }"
              :disabled="item.volumeUpDisabled"
              :aria-label="t('dashboard.audio.volumeUp')"
              @click="emit('adjust-audio-volume', 5)"
            >
              +
            </button>
            <button
              type="button"
              class="audio-mute-icon"
              :class="{ active: item.muted, playing: item.status === 'playing' }"
              :disabled="item.muteDisabled"
              :aria-label="item.muteText"
              :title="item.muteText"
              @click="emit('toggle-audio-mute')"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M11 5 6 9H3v6h3l5 4z" />
                <path v-if="item.muted" d="M15 9 19 15M19 9l-4 6" />
                <path v-else d="M15.5 8.5a5 5 0 0 1 0 7" />
              </svg>
            </button>
          </div>
        </div>

        <span v-else>{{ item.value }}</span>
      </DashboardInfoCard>
    </DashboardCardGrid>

    <DashboardHiddenBar
      v-if="editing && hiddenCards.length > 0"
      :label="t('dashboard.actions.hiddenCards')"
      :items="hiddenCards"
      @restore="emit('restore-card', $event)"
    />

    <DashboardEmptyState
      v-if="cards.length === 0 && !(editing && hiddenCards.length > 0)"
      :title="t('dashboard.empty.reachabilityTitle')"
      :description="t('dashboard.empty.reachabilityDesc')"
    />
  </section>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import DashboardSectionHeader from '../base/DashboardSectionHeader.vue'
import DashboardCardGrid from '../base/DashboardCardGrid.vue'
import DashboardInfoCard, { type DashboardInfoCardIcon } from '../base/DashboardInfoCard.vue'
import DashboardHiddenBar, { type HiddenLayoutItem } from '../base/DashboardHiddenBar.vue'
import DashboardEmptyState from '../base/DashboardEmptyState.vue'

export interface FmoInfoCardViewModel {
  id: string
  title: string
  value: string
  icon: DashboardInfoCardIcon
  active?: boolean
  status?: string
  disabled?: boolean
  actionText?: string
  muteText?: string
  muted?: boolean
  muteDisabled?: boolean
  volumeText?: string
  volumeDownDisabled?: boolean
  volumeUpDisabled?: boolean
}

export interface CoordinateDisplayRow {
  key: string
  integer: string
  fraction: string
}

withDefaults(
  defineProps<{
    cards: FmoInfoCardViewModel[]
    hiddenCards?: HiddenLayoutItem[]
    coordinateRows?: CoordinateDisplayRow[]
    radioFreqText?: string
    radioHeightText?: string
    radioAntText?: string
    todayLogs: number
    totalLogs: number
    uniqueCallsigns: number
    screenModeText?: string
    screenModeToggleText?: string
    screenModeLoading?: boolean
    screenModeSetting?: boolean
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
  }>(),
  {
    hiddenCards: () => [],
    coordinateRows: () => [],
    radioFreqText: '',
    radioHeightText: '',
    radioAntText: '',
    screenModeText: '',
    screenModeToggleText: '',
    screenModeLoading: false,
    screenModeSetting: false,
    editing: false,
    canMoveUp: false,
    canMoveDown: false
  }
)

const emit = defineEmits<{
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
  (e: 'open-channel-list'): void
  (e: 'move-card', id: string, delta: -1 | 1): void
  (e: 'hide-card', id: string): void
  (e: 'restore-card', id: string): void
  (e: 'refresh-screen-mode'): void
  (e: 'toggle-screen-mode'): void
  (e: 'toggle-audio'): void
  (e: 'adjust-audio-volume', delta: number): void
  (e: 'toggle-audio-mute'): void
}>()
</script>

<style scoped>
.reachability-panel {
  flex-shrink: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}

.radio-setup-content {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-right: 1.6rem;
  line-height: 1.25;
  z-index: 1;
}

.radio-setup-primary,
.radio-setup-antenna {
  display: flex;
  align-items: center;
  min-width: 0;
}

.radio-setup-primary {
  gap: 0.45rem;
  color: var(--text-primary);
  font-size: 0.88rem;
  font-weight: 700;
  white-space: nowrap;
}

.radio-setup-primary i {
  width: 1px;
  height: 0.85rem;
  flex: 0 0 auto;
  background: var(--border-secondary);
}

.radio-setup-antenna {
  gap: 0.35rem;
  color: var(--text-secondary);
  font-size: 0.88rem;
  font-weight: 700;
}

.radio-setup-antenna span {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.coordinate-content {
  position: relative;
  display: grid;
  grid-template-columns: max-content max-content max-content;
  column-gap: 0.2rem;
  min-width: 0;
  padding-right: 1.6rem;
  color: var(--text-secondary);
  font-size: 0.88rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1.25;
  z-index: 1;
}

.coordinate-row {
  display: contents;
}

.coordinate-row span:first-child {
  text-align: right;
}

.coordinate-row i {
  font-style: normal;
}

.screen-mode-content {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.28rem;
  width: 100%;
  min-width: 0;
  padding-right: 0.75rem;
  line-height: 1.2;
  z-index: 1;
}

.screen-mode-content strong {
  display: inline-flex;
  align-items: baseline;
  gap: 0.45rem;
  max-width: 100%;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 0.88rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.screen-mode-content strong span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.screen-mode-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  max-width: 100%;
  min-width: 0;
}

.screen-mode-content button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
}

.screen-mode-content button:disabled {
  cursor: default;
  opacity: 0.55;
}

.audio-control-content {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 0.24rem;
  width: 100%;
  min-width: 0;
  line-height: 1.2;
  z-index: 1;
}

.audio-control-main {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  width: 100%;
  min-width: 0;
  white-space: nowrap;
}

.audio-control-content strong {
  min-width: 0;
  color: var(--text-primary);
  font-size: 0.92rem;
  font-weight: 600;
}

.audio-volume-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  white-space: nowrap;
}

.audio-volume-label {
  color: var(--text-tertiary);
  font-size: 0.8rem;
  white-space: nowrap;
}

.audio-control-text,
.audio-volume-text {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
}

.audio-control-text.playing {
  color: var(--color-speaking);
}

.audio-volume-value {
  display: inline-block;
  color: var(--text-tertiary);
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  min-width: 4.2ch;
  text-align: center;
}

.audio-control-text:disabled,
.audio-volume-text:disabled,
.audio-mute-icon:disabled {
  cursor: default;
  opacity: 0.45;
}

.audio-mute-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
}

.audio-mute-icon svg {
  width: 0.92rem;
  height: 0.92rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.9;
}

.audio-mute-icon.active {
  color: var(--color-speaking);
}

:deep(.station-info-card-active) .audio-control-content strong,
:deep(.station-info-card-active) .audio-control-text,
:deep(.station-info-card-active) .audio-volume-label,
:deep(.station-info-card-active) .audio-volume-text,
:deep(.station-info-card-active) .audio-volume-value,
:deep(.station-info-card-active) .audio-mute-icon {
  color: var(--component-header-station-text);
}

@media (hover: hover) and (pointer: fine) {
  .audio-control-text:not(:disabled):hover,
  .audio-volume-text:not(:disabled):hover,
  .audio-mute-icon:not(:disabled):hover,
  .screen-mode-content button:not(:disabled):hover {
    background: transparent;
    color: var(--text-primary);
  }

  .audio-control-text.playing:not(:disabled):hover,
  .audio-volume-text.playing:not(:disabled):hover,
  .audio-mute-icon.playing:not(:disabled):hover {
    background: transparent;
    color: var(--color-speaking);
  }
}

@supports not (display: grid) {
  .coordinate-row {
    display: flex;
    align-items: center;
  }

  .coordinate-row span:first-child {
    min-width: 1.1rem;
  }
}
</style>
