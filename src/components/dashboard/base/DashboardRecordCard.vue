<template>
  <DashboardWatermarkCard
    :card-class="{
      'record-card': true,
      'event-chip': variant === 'event',
      'history-row': variant === 'history',
      'contact-row': variant === 'contact',
      active: active && variant === 'history',
      self: isSelf
    }"
    :role="keyboardAccessible && canSelect ? 'button' : undefined"
    :tabindex="keyboardAccessible && canSelect ? 0 : undefined"
    @click="handleSelect"
    @keydown="handleKeydown"
  >
    <template #watermark>
      <slot name="watermark">
        <span
          v-if="watermarkIndex !== undefined"
          class="record-index-bg"
          :class="{
            'event-index-bg': variant === 'event',
            'history-index-bg': variant === 'history',
            'contact-index-bg': variant === 'contact'
          }"
          aria-hidden="true"
        >
          {{ watermarkIndex }}
        </span>
      </slot>
    </template>

    <div class="record-body" :class="bodyClass">
      <div class="record-topline" :class="toplineClass">
        <strong :class="{ on: active && variant === 'history' }">{{ callsign || '-' }}</strong>
        <slot name="badge" />
      </div>

      <span v-if="selfLabel || countText !== undefined" class="record-count" :class="countClass">
        <span v-if="selfLabel" class="self-label">{{ selfLabel }}</span>
        <template v-else>{{ countText }}</template>
      </span>

      <slot name="meta" />
    </div>

    <div v-if="$slots.footer" class="record-footer" :class="footerClass">
      <slot name="footer" />
    </div>
  </DashboardWatermarkCard>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DashboardWatermarkCard from './DashboardWatermarkCard.vue'

const props = withDefaults(
  defineProps<{
    variant: 'event' | 'history' | 'contact'
    callsign: string
    countText?: string
    selfLabel?: string
    active?: boolean
    isSelf?: boolean
    watermarkIndex?: number
    interactive?: boolean
    allowSelfClick?: boolean
    keyboardAccessible?: boolean
  }>(),
  {
    countText: undefined,
    selfLabel: '',
    active: false,
    isSelf: false,
    watermarkIndex: undefined,
    interactive: true,
    allowSelfClick: false,
    keyboardAccessible: false
  }
)

const emit = defineEmits<{
  (e: 'select'): void
}>()

const canSelect = computed(() => props.interactive && (props.allowSelfClick || !props.isSelf))

const bodyClass = computed(() => ({
  'event-main': props.variant === 'event',
  'history-name': props.variant === 'history',
  'contact-name': props.variant === 'contact'
}))

const toplineClass = computed(() => ({
  'event-callsign-line': props.variant === 'event',
  'history-topline': props.variant === 'history',
  'contact-topline': props.variant === 'contact'
}))

const countClass = computed(() => ({
  'event-count': props.variant === 'event',
  'contact-count': props.variant === 'history',
  'contact-record-count': props.variant === 'contact'
}))

const footerClass = computed(() => ({
  'history-times': props.variant === 'history',
  'contact-times': props.variant === 'contact'
}))

function handleSelect() {
  if (!canSelect.value) return
  emit('select')
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.keyboardAccessible || !canSelect.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    emit('select')
  }
}
</script>

<style scoped>
.record-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 11.5rem;
  min-height: 6.1rem;
  padding: 0.72rem 0.8rem 0.78rem;
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
  cursor: pointer;
  line-height: 1.35;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.event-chip {
  justify-content: center;
  gap: 0.45rem;
  padding: 0.72rem 0.6rem 0.65rem;
}

.history-row {
  border-left: 3px solid transparent;
}

.contact-row {
  border-left: 0;
}

.record-card.self {
  cursor: default;
}

.record-card.history-row.active {
  border-left-color: var(--color-speaking);
  background: var(--alpha-success-08);
}

.record-index-bg {
  position: absolute;
  right: -0.14rem;
  bottom: -0.3rem;
  color: var(--text-primary);
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1;
  opacity: 0.065;
  pointer-events: none;
  z-index: 0;
}

.history-row.active .history-index-bg {
  color: var(--color-speaking);
  opacity: 0.095;
}

@media (hover: hover) and (pointer: fine) {
  .record-card:hover {
    background: var(--dashboard-card-bg-hover);
  }

  .record-card.history-row.active:hover {
    background: var(--alpha-success-08);
  }

  .record-card:hover :deep(.contact-stamp-bg) {
    opacity: 0.9;
    transform: scale(1.06);
  }
}

.record-body {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.38rem;
  min-width: 0;
  z-index: 1;
}

.event-main {
  flex: 0 1 auto;
  gap: 0;
}

.record-topline {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  min-width: 0;
  padding-right: 2.4rem;
}

.event-callsign-line {
  gap: 0.22rem;
}

.record-topline strong {
  display: block;
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-count {
  position: absolute;
  top: -0.24rem;
  right: -0.25rem;
  flex-shrink: 0;
  color: var(--text-tertiary);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  z-index: 2;
}

.history-row.active .record-topline strong.on,
.history-row.active .record-count {
  color: var(--color-speaking);
}

.self-label {
  display: inline-block;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1;
}

.record-footer {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  margin-top: auto;
  white-space: nowrap;
  z-index: 1;
}

@supports not (display: grid) {
  .record-card {
    flex: 1 1 11.5rem;
    margin: 0.225rem;
  }
}

@media (max-width: 760px) {
  .history-row {
    min-height: 6rem;
  }
}

@media (max-width: 520px) {
  .record-card {
    min-width: 0;
  }

  .history-row,
  .contact-row {
    min-height: 5.9rem;
    padding: 0.72rem 0.75rem 0.65rem;
  }

  @supports not (display: grid) {
    .record-card {
      flex-basis: calc(50% - 0.45rem);
      min-width: 0;
    }
  }
}

@media (max-width: 375px) {
  @supports not (display: grid) {
    .record-card {
      flex-basis: 100%;
    }
  }
}
</style>
