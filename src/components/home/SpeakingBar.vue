<template>
  <div
    v-if="fmoAddress && (eventsConnected || speakingHistory.length > 0)"
    class="speaking-bar"
    @click="$emit('click')"
  >
    <div class="speaking-bar-content">
      <span
        v-if="currentSpeaker || (multiSelectMode && multiSpeakerItems.length > 0)"
        class="speaking-indicator speaking"
      ></span>
      <span v-else class="speaking-indicator idle"></span>
      <span class="speaking-text">
        <template v-if="multiSelectMode && multiSpeakerItems.length > 0">
          <!-- 多选模式：显示所有服务器的当前发言者，格式：呼号[标记]、呼号[标记] -->
          {{ t('realtime.speaking.active') }}:
          <span
            v-for="(speaker, index) in multiSpeakerItems"
            :key="speaker.addressId"
            class="speaker-item"
          >
            <strong>{{ speaker.callsign }}[{{ getServerName(speaker.addressId) }}]</strong>
            <span v-if="speaker.callsign === selectedFromCallsign" class="self-tag"
              >&nbsp;{{ t('realtime.speaking.selfTag') }}</span
            >
            <strong v-if="!speaker.isPassport && todayContactedCallsigns.has(speaker.callsign)"
              >&nbsp;&#9733;</strong
            >
            <span v-if="speaker.contactCount" class="contact-count">
              &nbsp;x{{ speaker.contactCount }}
            </span>
            <span v-if="speaker.address" class="speaker-address">{{ speaker.address }}</span>
            <strong v-if="index < multiSpeakerItems.length - 1">&nbsp;&nbsp;&nbsp;&nbsp;</strong>
          </span>
        </template>
        <template v-else-if="!multiSelectMode && currentSpeaker">
          <!-- 单选模式：只显示当前发言者，不加标记 -->
          {{ t('realtime.speaking.active') }}: <strong>{{ currentSpeaker }}</strong>
          <span v-if="currentSpeaker === selectedFromCallsign" class="self-tag"
            >&nbsp;{{ t('realtime.speaking.selfTag') }}</span
          >
          <strong v-if="!activeSpeakerIsPassport && todayContactedCallsigns.has(currentSpeaker)"
            >&nbsp;&#9733;</strong
          >
          <span v-if="activeSpeakerContactCount" class="contact-count">
            &nbsp;x{{ activeSpeakerContactCount }}
          </span>
          <span v-if="currentSpeakerAddress" class="speaker-address">{{
            currentSpeakerAddress
          }}</span>
        </template>
        <template v-else> {{ t('realtime.speaking.idle') }} </template>
      </span>
      <button
        class="audio-toggle-btn"
        :class="{ playing: isAudioPlaying, muted: isAudioMuted }"
        :title="
          isAudioPlaying
            ? isAudioMuted
              ? t('realtime.audio.mute')
              : t('realtime.audio.stop')
            : t('realtime.audio.play')
        "
        @click.stop="$emit('toggle-audio')"
      >
        <span class="audio-icon">{{ isAudioPlaying ? '■' : '▶' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { normalizePassportCallsign } from '@fmologs/adapter-passport'
import { t } from '@/i18n'

const props = defineProps({
  currentSpeaker: {
    type: String,
    default: ''
  },
  currentSpeakerAddress: {
    type: String,
    default: ''
  },
  speakingHistory: {
    type: Array,
    default: () => []
  },
  fmoAddress: {
    type: String,
    default: ''
  },
  eventsConnected: {
    type: Boolean,
    default: false
  },
  selectedFromCallsign: {
    type: String,
    default: ''
  },
  allCurrentSpeakers: {
    type: Array,
    default: () => []
  },
  // 元素结构: { addressId, callsign, address }
  addressList: {
    type: Array,
    default: () => []
  },
  multiSelectMode: {
    type: Boolean,
    default: false
  },
  activeAddressId: {
    type: String,
    default: ''
  },
  isAudioPlaying: {
    type: Boolean,
    default: false
  },
  isAudioMuted: {
    type: Boolean,
    default: false
  },
  todayContactedCallsigns: {
    type: Set,
    default: () => new Set()
  },
  contactCounts: {
    type: Map,
    default: () => new Map()
  },
  passportContactCounts: {
    type: Map,
    default: () => new Map()
  }
})

function isPassportAddress(addressId) {
  const targetId = addressId || props.activeAddressId
  if (!targetId) return false
  const address = props.addressList.find((a) => a.id === targetId)
  return address?.sourceType === 'passport'
}

function getContactCount(callsign, addressId) {
  if (!callsign) return 0
  const normalized = String(callsign).trim().toUpperCase()
  const targetId = addressId || props.activeAddressId
  if (isPassportAddress(targetId)) {
    const map = props.passportContactCounts?.get(targetId)
    return map?.get(normalized) || map?.get(normalizePassportCallsign(normalized)) || 0
  }
  return props.contactCounts.get(callsign) || props.contactCounts.get(normalized) || 0
}

const activeSpeakerIsPassport = computed(() => isPassportAddress(props.activeAddressId))
const activeSpeakerContactCount = computed(() =>
  getContactCount(props.currentSpeaker, props.activeAddressId)
)
const multiSpeakerItems = computed(() =>
  props.allCurrentSpeakers.map((speaker) => ({
    ...speaker,
    isPassport: isPassportAddress(speaker.addressId),
    contactCount: getContactCount(speaker.callsign, speaker.addressId)
  }))
)

// 根据 addressId 获取服务器显示名称
function getServerName(addressId) {
  // 主服务器显示"主"
  if (addressId === props.activeAddressId) return t('realtime.speaking.primaryTag')
  const address = props.addressList.find((a) => a.id === addressId)
  if (!address) return '?'
  // 显示 numId，如果没有则降级显示在列表中的 index+1
  if (address.numId) return address.numId.toString()
  const index = props.addressList.findIndex((a) => a.id === addressId)
  return index !== -1 ? (index + 1).toString() : '?'
}

defineEmits(['click', 'toggle-audio'])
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

@media (hover: hover) and (pointer: fine) {
  .speaking-bar:hover {
    background: var(--bg-speaking-bar-hover);
  }
}

.speaking-bar-content {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 1.5rem;
}

.speaking-indicator {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  flex-shrink: 0;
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
  font-size: 1.1rem;
  color: var(--text-primary);
  line-height: 1.3rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.speaking-text strong {
  color: var(--color-speaking);
  font-weight: 700;
  font-size: 1.1rem;
}

/* 音频播放按钮 */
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
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 播放中状态 */
.audio-toggle-btn.playing .audio-icon {
  color: var(--color-speaking);
}

/* 静音状态 */
.audio-toggle-btn.muted .audio-icon {
  color: var(--text-disabled);
}

@media (hover: hover) and (pointer: fine) {
  .audio-toggle-btn:hover {
    background-color: var(--bg-table-hover);
  }

  .audio-toggle-btn:not(.playing):hover .audio-icon {
    color: var(--color-speaking);
  }
}

/* 发言者项样式 */
.speaker-item {
  display: inline;
}

/* 当前用户标签样式 */
/* .self-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.3em;
  border-radius: 2px;
  font-size: 0.6em;
  font-weight: 400;
  background: var(--alpha-warning-brown-12);
  color: var(--color-warning);
  line-height: 1;
  text-align: center;
  vertical-align: middle;
  position: relative;
  top: -0.08em;
  margin-left: 0.2em;
} */

.self-tag {
  font-size: 0.85em;
  color: var(--text-tertiary);
  font-weight: 600;
}

/* 地址显示样式 */
.speaker-address {
  display: inline;
  font-size: 0.85em;
  color: var(--text-tertiary);
  font-weight: 400;
  margin-left: 0.3em;
}

.contact-count {
  display: inline-flex;
  align-items: center;
  font-size: 0.75em;
  font-weight: 400;
  color: var(--text-tertiary);
  margin-left: 0.2em;
  vertical-align: middle;
  position: relative;
  top: -0.08em;
  line-height: 1;
}

@media (max-width: 760px) {
  .speaking-bar {
    padding: 0.4rem 0.75rem;
  }

  .speaking-bar-content {
    min-height: 2rem;
  }

  .speaking-text {
    font-size: 1.1rem;
  }

  .speaking-text strong {
    font-size: 1.3rem;
  }

  .speaking-expand {
    font-size: 0.9rem;
  }

  .audio-toggle-btn {
    width: 32px;
    height: 32px;
  }

  .audio-toggle-btn .audio-icon {
    font-size: 1rem;
  }
}

@media (min-width: 481px) and (max-width: 760px) {
  .speaking-bar {
    padding: 0.45rem 0.75rem;
  }

  .speaking-bar-content {
    gap: 0.6rem;
    min-height: 1.85rem;
  }

  .speaking-indicator {
    width: 15px;
    height: 15px;
  }

  .speaking-text {
    font-size: 1rem;
    line-height: 1.25rem;
  }

  .speaking-text strong {
    font-size: 1.15rem;
  }

  .audio-toggle-btn {
    width: 30px;
    height: 30px;
  }
}

@media (max-width: 480px) {
  .speaking-bar {
    padding: 0.35rem 0.5rem;
  }

  .speaking-bar-content {
    gap: 0.5rem;
    min-height: 1.8rem;
  }

  .speaking-indicator {
    width: 14px;
    height: 14px;
  }

  .speaking-text {
    font-size: 1rem;
  }

  .speaking-text strong {
    font-size: 1.2rem;
  }

  .speaking-expand {
    font-size: 0.85rem;
  }

  .audio-toggle-btn {
    width: 28px;
    height: 28px;
  }

  .audio-toggle-btn .audio-icon {
    font-size: 0.85rem;
  }
}
</style>
