<template>
  <section
    class="dashboard-hero"
    :class="{ active: isActive, 'self-speaking': selfSpeaking }"
    :title="t('dashboard.hero.doubleClickFullscreen')"
    @dblclick="emit('dblclick-fullscreen')"
  >
    <span v-if="speaker && elements.watermark" class="hero-watermark" aria-hidden="true">
      {{ speaker.callsign }}
      <span class="hero-watermark-count">x{{ speaker.contactCount }}</span>
    </span>

    <div
      v-if="clockState.showClockBar"
      class="speaker-clock"
      :aria-label="t('dashboard.hero.currentTime')"
    >
      <slot name="clock-prefix" />
      <template v-if="clockState.showClock">
        <time v-if="elements['local-time']" :datetime="localIso">{{ localTimeText }}</time>
        <span
          v-if="elements['local-time'] && elements['utc-time']"
          class="speaker-clock-divider"
          aria-hidden="true"
          >|</span
        >
        <time v-if="elements['utc-time']" :datetime="utcIso">{{ utcTimeText }}</time>
      </template>
    </div>

    <div
      v-if="speaker"
      class="hero-content"
      :class="{
        'without-clock': !clockState.showClockBar,
        'with-stacked-clock': clockState.showStackedClock,
        'with-device-select': hasClockPrefix
      }"
    >
      <div class="hero-station">
        <div v-if="showSpeakerIdentity" class="speaker-title">
          <div class="speaker-identity">
            <span v-if="elements.callsign" class="speaker-callsign" :class="{ idle: !isActive }">
              {{ speaker.callsign }}
            </span>
            <span v-if="elements['contact-meta']" class="speaker-contact-meta">
              <span class="speaker-contact-count">x{{ speaker.contactCount }}</span>
              <slot name="contact-badge" />
            </span>
          </div>
        </div>

        <div v-if="showSpeakerDetails" class="speaker-details">
          <span v-if="elements['server-name'] && speaker.serverName" class="detail-tag">{{
            speaker.serverName
          }}</span>
          <span v-if="elements.grid && speaker.grid" class="speaker-grid">{{ speaker.grid }}</span>
          <span v-if="elements.address && speaker.address">{{ speaker.address }}</span>
          <slot name="details-extra" />
        </div>

        <div v-if="elements.geo && geoText" class="metric-block geo-block">
          <span class="geo-icon" :style="{ transform: `rotate(${geoBearing ?? 0}deg)` }">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4 19 20 12 16 5 20 12 4Z" />
            </svg>
          </span>
          <strong>{{ geoText }}</strong>
        </div>
      </div>

      <div v-if="elements.duration" class="hero-metrics">
        <div class="metric-block duration-block">
          <span
            v-if="ownCallsign !== undefined"
            class="duration-own-callsign"
            :class="{ visible: selfSpeaking && !isActive && Boolean(ownCallsign) }"
          >
            {{ ownCallsign }}
          </span>
          <span>{{ durationLabel }}</span>
          <strong
            v-if="durationText"
            :class="{
              'self-speaking-duration': durationVariant === 'self',
              'idle-duration': durationVariant === 'idle'
            }"
          >
            {{ durationText }}
          </strong>
        </div>
      </div>
    </div>

    <div
      v-else
      class="hero-empty"
      :class="{
        'with-device-select': hasClockPrefix
      }"
    >
      <div>
        <span
          v-if="ownCallsign !== undefined"
          class="hero-own-callsign"
          :class="{ visible: selfSpeaking && Boolean(ownCallsign) }"
        >
          {{ ownCallsign }}
        </span>
        <strong>{{ emptyTitle }}</strong>
        <span v-if="emptySubtitle">{{ emptySubtitle }}</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { resolveHeroClockState } from '@/composables/useDashboardClock'

export interface DashboardHeroSpeaker {
  callsign: string
  contactCount: number
  serverName?: string
  grid?: string
  address?: string
}

export interface DashboardHeroElements {
  'local-time'?: boolean
  'utc-time'?: boolean
  watermark?: boolean
  callsign?: boolean
  'contact-meta'?: boolean
  'server-name'?: boolean
  grid?: boolean
  address?: boolean
  geo?: boolean
  duration?: boolean
}

const props = withDefaults(
  defineProps<{
    speaker: DashboardHeroSpeaker | null
    isActive: boolean
    selfSpeaking?: boolean
    elements: DashboardHeroElements
    hasClockPrefix?: boolean
    localIso?: string
    utcIso?: string
    localTimeText?: string
    utcTimeText?: string
    geoText?: string
    geoBearing?: number | null
    durationLabel?: string
    durationText?: string
    durationVariant?: 'active' | 'self' | 'idle'
    ownCallsign?: string
    emptyTitle?: string
    emptySubtitle?: string
  }>(),
  {
    selfSpeaking: false,
    hasClockPrefix: false,
    localIso: '',
    utcIso: '',
    localTimeText: '',
    utcTimeText: '',
    geoText: '',
    geoBearing: null,
    durationLabel: '',
    durationText: '',
    durationVariant: 'idle',
    ownCallsign: undefined,
    emptyTitle: '',
    emptySubtitle: ''
  }
)

const emit = defineEmits<{
  (e: 'dblclick-fullscreen'): void
}>()

const clockState = computed(() =>
  resolveHeroClockState({
    hasSpeaker: Boolean(props.speaker),
    localTime: Boolean(props.elements['local-time']),
    utcTime: Boolean(props.elements['utc-time']),
    hasClockPrefix: props.hasClockPrefix
  })
)

const showSpeakerIdentity = computed(() =>
  Boolean(props.elements.callsign || props.elements['contact-meta'])
)

const showSpeakerDetails = computed(() =>
  Boolean(props.elements['server-name'] || props.elements.grid || props.elements.address)
)
</script>

<style scoped>
.dashboard-hero {
  position: relative;
  flex-shrink: 0;
  overflow: hidden;
  padding: 0.9rem 1.1rem;
  border: 1px solid var(--border-secondary);
  border-radius: 10px;
  background: linear-gradient(135deg, var(--bg-card), var(--bg-table-stripe));
  -webkit-user-select: none;
  user-select: none;
}

.dashboard-hero.active {
  background: linear-gradient(135deg, var(--bg-speaking-bar), var(--bg-card));
}

.dashboard-hero.self-speaking:not(.active) {
  background: linear-gradient(270deg, var(--dashboard-self-speaking-bg), var(--bg-card));
}

.dashboard-hero::before {
  position: absolute;
  top: 0;
  right: auto;
  bottom: 0;
  left: 0;
  width: 4px;
  background: var(--text-disabled);
  content: '';
  z-index: 2;
}

.dashboard-hero.active::before {
  background: var(--color-speaking);
}

.dashboard-hero.self-speaking:not(.active)::before {
  top: 0;
  right: 0;
  bottom: 0;
  left: auto;
  width: 4px;
  background: var(--color-speaking);
  box-shadow: -5px 0 16px var(--dashboard-speaking-shadow);
  opacity: 1;
}

.hero-watermark {
  position: absolute;
  top: 0;
  right: 0.45rem;
  bottom: 0;
  left: 0.85rem;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  color: var(--text-primary);
  font-size: 6rem;
  font-size: clamp(3.8rem, 15vw, 8.8rem);
  font-weight: 800;
  line-height: 0.9;
  opacity: 0.045;
  overflow: hidden;
  pointer-events: none;
  text-transform: uppercase;
  white-space: nowrap;
  z-index: 0;
}

.hero-watermark-count {
  margin-left: 0.28em;
  text-transform: none;
}

.dashboard-hero.active .hero-watermark {
  color: var(--color-speaking);
  opacity: 0.075;
}

.speaker-clock {
  position: absolute;
  top: 0.72rem;
  right: 1.1rem;
  left: 1.1rem;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.16rem 0.55rem;
  max-width: 100%;
  color: var(--text-tertiary);
  font-family: 'IntelOneMono', monospace;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.2;
  opacity: 0.86;
  pointer-events: none;
  text-align: right;
  z-index: 3;
}

.speaker-clock time {
  color: var(--text-tertiary);
  white-space: nowrap;
}

.speaker-clock-divider {
  color: var(--text-disabled);
  font-weight: 400;
  opacity: 0.7;
}

.hero-content {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: stretch;
  gap: 1rem;
  padding-top: 1.35rem;
  z-index: 1;
}

.hero-content.without-clock {
  padding-top: 0;
}

.hero-station {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.speaker-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.speaker-identity {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
}

.speaker-callsign {
  color: var(--color-speaking);
  font-size: 3.2rem;
  font-size: clamp(2.45rem, 5.8vw, 4.1rem);
  font-weight: 800;
  letter-spacing: 0;
  line-height: 0.95;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.speaker-callsign.idle {
  color: var(--text-secondary);
}

.speaker-contact-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  white-space: nowrap;
}

.speaker-contact-count {
  color: var(--text-tertiary);
  font-size: 3.2rem;
  font-size: clamp(2.45rem, 5.8vw, 4.1rem);
  font-weight: 800;
  line-height: 0.95;
  white-space: nowrap;
}

.speaker-details {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem 0.55rem;
  min-width: 0;
  margin-top: 0.45rem;
  color: var(--text-tertiary);
  font-size: 0.88rem;
}

.speaker-grid {
  text-transform: uppercase;
}

.detail-tag {
  max-width: 100%;
  padding: 0.08rem 0.42rem;
  border-radius: 4px;
  background: var(--alpha-neutral-12);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-station .geo-block {
  margin-top: 0.55rem;
}

.geo-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.45rem;
  height: 1.45rem;
  border: 2px solid var(--text-disabled);
  border-radius: 50%;
  background: var(--alpha-neutral-12);
  color: var(--text-tertiary);
  transform-origin: center;
}

.geo-icon svg {
  display: block;
  width: 1.12rem;
  height: 1.12rem;
  fill: currentColor;
  transform: translateY(-0.08rem);
}

.dashboard-hero.active .geo-icon {
  border-color: var(--color-speaking);
  background: var(--alpha-success-12);
  color: var(--color-speaking);
}

.hero-metrics {
  display: grid;
  grid-template-columns: auto;
  gap: 0.5rem;
  align-items: stretch;
}

.metric-block {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 7.2rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-table-stripe);
}

.metric-block span {
  color: var(--text-tertiary);
  font-size: 0.9rem;
  font-weight: 500;
  line-height: 1.2;
}

.metric-block strong {
  color: var(--color-speaking);
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.1;
  margin-top: 0.22rem;
  white-space: nowrap;
}

.geo-block {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  align-self: flex-start;
  column-gap: 0.45rem;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
}

.geo-block strong {
  display: block;
  min-width: 0;
  margin-top: 0;
  color: var(--text-tertiary);
  font-size: 1.02rem;
  font-weight: 700;
}

.dashboard-hero.active .geo-block strong {
  color: var(--color-speaking);
}

.duration-block {
  min-width: 6.5rem;
  align-items: flex-end;
  padding-right: 0;
  padding-left: 0.6rem;
  border-color: transparent;
  background: transparent;
  text-align: right;
}

.duration-block .idle-duration {
  color: var(--text-secondary);
}

.duration-block .self-speaking-duration {
  color: var(--color-speaking);
}

.duration-block .duration-own-callsign {
  min-height: 1.75rem;
  max-width: 10rem;
  color: var(--color-speaking);
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.15;
  overflow: hidden;
  text-overflow: ellipsis;
  text-transform: uppercase;
  visibility: hidden;
  white-space: nowrap;
}

.duration-block .duration-own-callsign.visible {
  visibility: visible;
}

.duration-block strong {
  font-size: 1.65rem;
}

.hero-empty {
  position: relative;
  display: grid;
  place-items: center;
  align-items: center;
  justify-items: center;
  min-height: 6.7rem;
  color: var(--text-secondary);
  text-align: center;
  z-index: 1;
}

.hero-empty strong,
.hero-empty span {
  display: block;
}

.hero-own-callsign {
  min-height: 2.45rem;
  color: var(--color-speaking);
  font-size: 1.82rem;
  font-weight: 800;
  line-height: 1.15;
  word-break: break-word;
  overflow-wrap: anywhere;
  text-transform: uppercase;
  visibility: hidden;
}

.hero-own-callsign.visible {
  visibility: visible;
}

.hero-empty span {
  margin-top: 0.24rem;
  color: var(--text-tertiary);
  font-size: 0.92rem;
}

.hero-empty .hero-own-callsign {
  margin-top: 0;
  color: var(--color-speaking);
  font-size: 1.82rem;
}

.hero-empty strong {
  color: var(--text-primary);
  font-size: 1.12rem;
  font-weight: 500;
}

@supports not (display: grid) {
  .hero-content {
    display: flex;
    align-items: stretch;
  }

  .hero-station {
    flex: 1 1 auto;
  }

  .hero-metrics {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
  }

  .geo-block {
    display: flex;
    align-items: center;
  }

  .hero-empty {
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

@media (max-width: 760px) {
  .hero-content {
    grid-template-columns: 1fr;
    gap: 0.75rem;
    padding-top: 1.6rem;
  }

  .hero-content.with-stacked-clock {
    padding-top: 2.75rem;
  }

  .hero-content.with-device-select {
    padding-top: 3.1rem;
  }

  .hero-content.with-stacked-clock.with-device-select {
    padding-top: 4.1rem;
  }

  .hero-content.without-clock {
    padding-top: 0;
  }

  .hero-empty.with-device-select {
    padding-top: 3.1rem;
  }

  .hero-metrics {
    grid-template-columns: auto;
    justify-content: end;
    justify-self: stretch;
  }

  .metric-block,
  .geo-block {
    min-width: 0;
  }

  .metric-block strong {
    font-size: 1.25rem;
  }

  .speaker-callsign,
  .speaker-contact-count {
    font-size: 2.75rem;
    font-size: clamp(2.45rem, 12vw, 3.2rem);
  }

  .speaker-contact-meta {
    flex-basis: 100%;
  }

  .speaker-clock {
    flex-direction: column;
    align-items: flex-end;
    gap: 0.18rem;
  }

  .speaker-clock-divider {
    display: none;
  }

  @supports not (display: grid) {
    .hero-content {
      flex-direction: column;
    }

    .hero-metrics {
      align-self: flex-end;
    }
  }
}

@media (max-width: 520px) {
  .dashboard-hero {
    padding: 0.8rem 0.9rem;
  }

  .speaker-details {
    padding-left: 0;
  }

  .hero-metrics {
    grid-template-columns: 1fr;
    justify-self: end;
  }
}
</style>
