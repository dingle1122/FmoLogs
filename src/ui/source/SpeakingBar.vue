<template>
  <div v-if="visible" class="speaking-bar" @click="emit('click')">
    <div class="speaking-bar-content">
      <span v-if="currentSpeaker" class="speaking-indicator speaking"></span>
      <span v-else class="speaking-indicator idle"></span>
      <span class="speaking-text">
        <template v-if="currentSpeaker">
          {{ t('realtime.speaking.active') }}:
          <strong>{{ currentSpeaker.callsign }}</strong>
          <span v-if="isSelfSpeaking" class="self-tag">&nbsp;ME</span>
          <strong v-if="isTodayContacted">&nbsp;&#9733;</strong>
          <span v-if="contactCount > 0" class="contact-count">&nbsp;x{{ contactCount }}</span>
          <span v-if="speakerAddress" class="speaker-address">{{ speakerAddress }}</span>
          <span v-else-if="currentSpeaker.grid" class="speaker-address">{{
            currentSpeaker.grid
          }}</span>
        </template>
        <template v-else>{{ t('realtime.speaking.idle') }}</template>
      </span>
      <button
        type="button"
        class="audio-toggle-btn"
        :class="{ playing: isAudioPlaying, muted: isAudioMuted }"
        :title="isAudioPlaying ? t('realtime.audio.stop') : t('realtime.audio.play')"
        @click.stop="emit('toggle-audio')"
      >
        <span class="audio-icon">{{ isAudioPlaying ? '■' : '▶' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SpeakingHistoryItem } from '@fmologs/qso-core'
import { t } from '@/i18n'

withDefaults(
  defineProps<{
    visible?: boolean
    currentSpeaker: SpeakingHistoryItem | null
    speakerAddress?: string
    isSelfSpeaking?: boolean
    isTodayContacted?: boolean
    contactCount?: number
    isAudioPlaying?: boolean
    isAudioMuted?: boolean
  }>(),
  {
    visible: true,
    speakerAddress: '',
    isSelfSpeaking: false,
    isTodayContacted: false,
    contactCount: 0,
    isAudioPlaying: false,
    isAudioMuted: false
  }
)

const emit = defineEmits<{
  (e: 'click'): void
  (e: 'toggle-audio'): void
}>()
</script>

<style scoped>
.speaking-bar {
  flex-shrink: 0;
  background: var(--bg-speaking-bar);
  border-bottom: 2px solid var(--border-speaking-bar);
  padding: 0.6rem 1rem;
  cursor: pointer;
  transition: background 0.2s;
}

@media (hover: hover) {
  .speaking-bar:hover {
    background: var(--bg-speaking-bar-hover);
  }
}

.speaking-bar-content {
  display: flex;
  align-items: center;
  min-height: 1.5rem;
}

.speaking-indicator {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  flex-shrink: 0;
  margin-right: 0.75rem;
}

.speaking-indicator.speaking {
  background: var(--color-speaking);
  animation: pulse 1.5s infinite;
}

.speaking-indicator.idle {
  background: var(--text-disabled);
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.6;
    transform: scale(1.1);
  }
}

.speaking-text {
  flex: 1;
  font-size: 1.05rem;
  color: var(--text-primary);
  line-height: 1.3rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 0.75rem;
}

.speaking-text strong {
  color: var(--color-speaking);
  font-weight: 700;
  font-size: 1.1rem;
}

.audio-toggle-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  margin: 0;
  border: none;
  background: var(--bg-table-hover);
  cursor: pointer;
  flex-shrink: 0;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.audio-toggle-btn .audio-icon {
  font-size: 0.9rem;
  color: var(--text-tertiary);
  line-height: 1;
}

.audio-toggle-btn.playing .audio-icon {
  color: var(--color-speaking);
}

.audio-toggle-btn.muted .audio-icon {
  color: var(--text-disabled);
}

.self-tag {
  font-size: 0.85em;
  color: var(--text-tertiary);
  font-weight: 600;
}

.speaker-address {
  display: inline;
  font-size: 0.85em;
  color: var(--text-tertiary);
  font-weight: 400;
  margin-left: 0.35em;
}

.contact-count {
  display: inline-flex;
  align-items: center;
  font-size: 0.75em;
  font-weight: 400;
  color: var(--text-tertiary);
  margin-left: 0.2em;
}

@media (max-width: 760px) {
  .speaking-bar {
    padding: 0.45rem 0.75rem;
  }

  .speaking-bar-content {
    min-height: 1.9rem;
  }

  .audio-toggle-btn {
    width: 30px;
    height: 30px;
  }
}
</style>
