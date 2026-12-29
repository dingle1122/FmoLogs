<template>
  <div class="station-info-item">
    <DashboardWatermarkCard
      :tag="actionable && !editing ? 'button' : 'div'"
      :card-class="{
        'station-info-card': true,
        'station-info-card-action': actionable && !editing,
        'station-info-card-active': active,
        'station-info-card-editing': editing
      }"
      :disabled="actionable && !editing ? disabled : false"
      :title="title"
      :aria-label="ariaLabel || (value ? `${title}：${value}` : title)"
      @click="handleCardClick"
    >
      <template v-if="editing" #top-bar>
        <div class="station-card-layout-actions">
          <button
            type="button"
            :title="t('dashboard.actions.moveLeft')"
            :disabled="!canMoveLeft"
            @click.stop="emit('move-left')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <button
            type="button"
            :title="t('dashboard.actions.moveRight')"
            :disabled="!canMoveRight"
            @click.stop="emit('move-right')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button type="button" :title="t('dashboard.actions.hide')" @click.stop="emit('hide')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3 21 21" />
              <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
              <path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1" />
              <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
            </svg>
          </button>
        </div>
      </template>

      <template #watermark>
        <svg
          v-if="icon === 'radio'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m4 7 13-4" />
          <rect x="3" y="7" width="18" height="14" rx="2" />
          <circle cx="15.5" cy="14" r="3" />
          <path d="M7 12h3M7 16h2" />
        </svg>
        <svg
          v-else-if="icon === 'frequency'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M2 12h3l2-6 4 12 3-9 3 6h5" />
        </svg>
        <svg
          v-else-if="icon === 'coordinate'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        <svg
          v-else-if="icon === 'grid'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
        </svg>
        <svg
          v-else-if="icon === 'address'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z" />
          <path d="M9 4v13.5M15 6.5V20" />
        </svg>
        <svg
          v-else-if="icon === 'contacts'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <svg
          v-else-if="icon === 'audio'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M11 5 6 9H3v6h3l5 4z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 6a8.5 8.5 0 0 1 0 12" />
        </svg>
        <svg
          v-else-if="icon === 'screen-mode'"
          class="station-info-watermark"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
        <svg
          v-else-if="icon === 'station'"
          class="station-info-watermark station-channel-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            d="M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM20 3H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1zM7 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"
          />
        </svg>
      </template>

      <slot>
        <div v-if="subtitle !== undefined" class="station-card-stack">
          <strong class="station-card-title">
            <span>{{ value }}</span>
          </strong>
          <span class="station-card-sub">{{ subtitle }}</span>
        </div>
        <span v-else class="station-info-text">{{ value }}</span>
      </slot>
    </DashboardWatermarkCard>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import DashboardWatermarkCard from './DashboardWatermarkCard.vue'

export type DashboardInfoCardIcon =
  | 'station'
  | 'radio'
  | 'frequency'
  | 'coordinate'
  | 'grid'
  | 'address'
  | 'contacts'
  | 'audio'
  | 'screen-mode'

const props = withDefaults(
  defineProps<{
    icon?: DashboardInfoCardIcon
    title?: string
    ariaLabel?: string
    value?: string
    subtitle?: string
    actionable?: boolean
    active?: boolean
    disabled?: boolean
    editing?: boolean
    canMoveLeft?: boolean
    canMoveRight?: boolean
  }>(),
  {
    icon: undefined,
    title: '',
    ariaLabel: '',
    value: '',
    subtitle: undefined,
    actionable: false,
    active: false,
    disabled: false,
    editing: false,
    canMoveLeft: false,
    canMoveRight: false
  }
)

const emit = defineEmits<{
  (e: 'click'): void
  (e: 'move-left'): void
  (e: 'move-right'): void
  (e: 'hide'): void
}>()

function handleCardClick() {
  if (props.actionable && !props.editing && !props.disabled) {
    emit('click')
  }
}
</script>

<style scoped>
.station-info-item {
  min-width: 11.5rem;
}

.station-info-card {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 4.5rem;
  padding: 0.7rem 0.75rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-secondary);
  font-family: inherit;
  text-align: left;
  box-sizing: border-box;
}

.station-info-watermark {
  position: absolute;
  right: -0.15rem;
  bottom: -0.35rem;
  width: 3.3rem;
  height: 3.3rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
  opacity: 0.075;
  pointer-events: none;
  z-index: 0;
}

.station-channel-icon {
  fill: currentColor;
  stroke: none;
}

.station-info-card-action {
  border-color: var(--component-header-station-hover-border);
  background: var(--component-header-station-bg);
  color: var(--component-header-station-text);
  cursor: pointer;
}

.station-info-card-action:disabled {
  cursor: default;
  opacity: 0.65;
}

.station-info-card-active {
  border-color: var(--component-header-station-hover-border);
  background: var(--component-header-station-bg);
  color: var(--component-header-station-text);
}

.station-info-card-editing {
  min-height: 6.4rem;
  padding-top: 2.45rem;
}

.station-card-layout-actions {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.25rem;
  min-height: 2rem;
  padding: 0.28rem 0.42rem;
  border-bottom: 1px solid var(--border-light);
  background: var(--dashboard-card-bg-soft);
  z-index: 3;
}

.station-card-layout-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.55rem;
  height: 1.55rem;
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-action-bg);
  color: var(--text-tertiary);
}

.station-card-layout-actions button:disabled {
  cursor: default;
  opacity: 0.3;
}

.station-card-layout-actions svg {
  width: 0.92rem;
  height: 0.92rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

@media (hover: hover) and (pointer: fine) {
  .station-info-card-action:not(:disabled):hover {
    border-color: var(--component-header-station-hover-border);
    background: var(--component-header-station-hover-bg);
    color: var(--component-header-station-text);
  }

  .station-card-layout-actions button:not(:disabled):hover {
    border-color: var(--border-secondary);
    background: var(--dashboard-action-bg);
    color: var(--text-secondary);
  }
}

.station-info-card > :deep(span),
.station-info-text {
  position: relative;
  display: -webkit-box;
  min-width: 0;
  padding-right: 1.6rem;
  overflow: hidden;
  font-size: 0.88rem;
  font-weight: 600;
  line-height: 1.25;
  word-break: break-word;
  overflow-wrap: anywhere;
  text-overflow: ellipsis;
  white-space: pre-line;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  z-index: 1;
}

.station-card-stack,
:deep(.station-card-stack) {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  width: 100%;
  min-width: 0;
  padding-right: 1.6rem;
  line-height: 1.2;
  z-index: 1;
}

.station-card-title,
:deep(.station-card-title) {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 100%;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--text-primary);
}

.station-info-card-action .station-card-title,
.station-info-card-action :deep(.station-card-title) {
  color: inherit;
}

.station-card-title > span:first-child,
:deep(.station-card-title > span:first-child) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.station-card-sub,
:deep(.station-card-sub) {
  color: var(--text-tertiary);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.station-info-card-action .station-card-sub,
.station-info-card-action :deep(.station-card-sub) {
  color: inherit;
  opacity: 0.82;
}

:deep(.contact-stats-content) {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-right: 1.6rem;
  line-height: 1.2;
  z-index: 1;
}

:deep(.contact-stats-content strong) {
  color: var(--text-primary);
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
  font-weight: 800;
}

:deep(.contact-stats-content span) {
  margin-top: 0.2rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

@supports not (display: grid) {
  .station-info-item {
    flex: 1 1 11.5rem;
    margin: 0.225rem;
  }
}

@media (max-width: 520px) {
  .station-info-item {
    min-width: 0;
  }

  .station-info-card {
    min-width: 0;
    max-width: none;
    min-height: 4.5rem;
  }

  @supports not (display: grid) {
    .station-info-item {
      flex-basis: calc(50% - 0.45rem);
      min-width: 0;
    }
  }
}

@media (max-width: 375px) {
  @supports not (display: grid) {
    .station-info-item {
      flex-basis: 100%;
    }
  }
}
</style>
