import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getPooledFmoClient } from '@/bridge'
import { t } from '@/i18n'
import { getPlatform } from '../platform'
import type { AudioStatus } from '../platform/types/audio'

// 原生侧（Android）托管音频时，由原生自行处理 host 静音
const hasNativeAudio = getPlatform().capabilities.hasNativeAudio

function statusToText(s: AudioStatus): string {
  switch (s) {
    case 'connecting':
      return t('runtime.audio.connecting')
    case 'connected':
      return t('runtime.audio.connected')
    case 'playing':
      return t('runtime.audio.playing')
    case 'reconnecting':
      return t('runtime.audio.reconnecting')
    case 'error':
      return t('runtime.audio.error')
    case 'disconnected':
      return t('runtime.audio.disconnected')
    default:
      return ''
  }
}

/**
 * 音频播放 store（替代 composables/useAudioPlayer.js）。
 *
 * 职责：
 * - 维护 isPlaying / isMuted / hostMuted / audioStatus 响应式 state
 * - 驱动 platform.audio 执行 start/stop/setVolume/setMuted/resume
 * - 驱动 platform.background 在播放时启/停后台保活（Android 前台服务 + WakeLock）
 * - 订阅 platform.audio 的 onStatus / onMuteChanged 回推
 * - host 静音规则：Web 端通过 setVolume(0) 叠加实现，Android 交给原生
 */
export const useAudioPlayerStore = defineStore('audioPlayer', () => {
  const isPlaying = ref(false)
  const isMuted = ref(false)
  const hostMuted = ref(false)
  const audioStatus = ref('')

  let listenersInstalled = false
  let visibilityBound = false
  let awaitingStartStatus = false
  let startRequestSeq = 0

  // 非响应式：记录用户设置的音量（用于 hostMuted 恢复/取消静音）
  let currentVolumePercent = 100

  function installListeners() {
    if (listenersInstalled) return
    listenersInstalled = true
    const p = getPlatform()

    p.audio.onStatus((s) => {
      if (awaitingStartStatus && (s === 'disconnected' || s === 'error')) return
      if (s === 'connecting' || s === 'connected' || s === 'playing') awaitingStartStatus = false
      audioStatus.value = statusToText(s)
      if (s === 'disconnected' || s === 'error') {
        isPlaying.value = false
        isMuted.value = false
        getPlatform()
          .background.disable()
          .catch(() => {})
      }
    })

    p.audio.onMuteChanged((muted) => {
      isMuted.value = muted
      if (!muted && isPlaying.value && !hostMuted.value) {
        getPlatform()
          .audio.setVolume(currentVolumePercent)
          .catch(() => {})
      }
    })

    if (!visibilityBound) {
      document.addEventListener('visibilitychange', onVisibilityChange)
      visibilityBound = true
    }
  }

  function onVisibilityChange() {
    if (!isPlaying.value) return
    if (document.visibilityState === 'visible') {
      // Web：可能因页面隐藏 AudioContext 被挂起；Android：no-op
      getPlatform()
        .audio.resume()
        .catch(() => {})
    }
  }

  // ========== 公共 actions ==========
  async function stopAudioInternal() {
    try {
      await getPlatform().audio.stop()
    } catch {
      /* ignore */
    }
    isPlaying.value = false
    isMuted.value = false
    hostMuted.value = false
    audioStatus.value = ''
    try {
      await getPlatform().background.disable()
    } catch {
      /* ignore */
    }
  }

  let latestAction: 'start' | 'stop' = 'stop'
  const isStopRequested = () => latestAction === 'stop'

  async function startAudio(host: string, protocol: string, muted = false, volumePercent = 100) {
    if (!host) return
    installListeners()

    latestAction = 'start'
    const seq = ++startRequestSeq
    // 先停旧的
    awaitingStartStatus = true
    await stopAudioInternal()
    if (seq !== startRequestSeq) return

    const client = getPooledFmoClient(host, protocol)
    const url = client.getAudioStreamUrl?.() || ''
    if (!url) {
      awaitingStartStatus = false
      return
    }

    const parsedVolume = Number(volumePercent)
    const safeVolume = Number.isFinite(parsedVolume)
      ? Math.max(0, Math.min(200, parsedVolume))
      : 100
    currentVolumePercent = safeVolume
    isPlaying.value = true
    isMuted.value = muted

    // 启动保活（Android 前台服务；Web 申请 WakeLock）
    try {
      await getPlatform().background.enable()
    } catch {
      /* ignore */
    }
    if (seq !== startRequestSeq) {
      if (isStopRequested()) {
        getPlatform()
          .background.disable()
          .catch(() => {})
      }
      return
    }
    try {
      await getPlatform().audio.start({ url, volumePercent: safeVolume, muted })
      if (seq !== startRequestSeq) {
        if (isStopRequested()) {
          await getPlatform()
            .audio.stop()
            .catch(() => {})
          await getPlatform()
            .background.disable()
            .catch(() => {})
        }
        return
      }
    } catch (e) {
      if (seq !== startRequestSeq) return
      awaitingStartStatus = false
      console.warn('[Audio] start failed', e)
      audioStatus.value = t('runtime.audio.error')
      isPlaying.value = false
      isMuted.value = false
      try {
        await getPlatform().background.disable()
      } catch {
        /* ignore */
      }
    }
  }

  async function stopAudio() {
    latestAction = 'stop'
    startRequestSeq++
    awaitingStartStatus = false
    await stopAudioInternal()
  }

  async function toggleAudio(host: string, protocol: string, volumePercent = 100) {
    if (isPlaying.value) {
      await stopAudio()
    } else {
      await startAudio(host, protocol, false, volumePercent)
    }
  }

  async function muteAudio() {
    if (!isPlaying.value) return
    await getPlatform().audio.setMuted(true)
    isMuted.value = true
  }

  async function unmuteAudio(volumePercent?: number) {
    if (!isPlaying.value) return
    const targetVolume = volumePercent !== undefined ? volumePercent : currentVolumePercent
    currentVolumePercent = targetVolume
    await getPlatform().audio.setMuted(false)
    // host 静音期间不恢复实际音量
    if (!hostMuted.value) {
      await getPlatform().audio.setVolume(targetVolume)
    }
    isMuted.value = false
  }

  async function setVolume(volumePercent: number) {
    currentVolumePercent = volumePercent
    if (!isPlaying.value || isMuted.value || hostMuted.value) return
    await getPlatform().audio.setVolume(volumePercent)
  }

  /**
   * 当前用户（host）发言时自动静音。
   * - 原生音频：由原生侧监听 events 自行处理，此处 no-op
   * - Web：优先走独立 hostMuted 开关，避免覆盖 WebAudioService.lastVolumePercent
   */
  async function setHostMuted(m: boolean) {
    if (hasNativeAudio) return
    hostMuted.value = m
    if (!isPlaying.value) return
    const audio = getPlatform().audio
    if (typeof audio.setHostMuted === 'function') {
      await audio.setHostMuted(m)
      return
    }
    if (m) {
      await audio.setVolume(0)
    } else if (!isMuted.value) {
      await audio.setVolume(currentVolumePercent)
    }
  }

  async function resumeAudio() {
    await getPlatform().audio.resume()
  }

  /**
   * 占位：原 composable 里已降为 no-op（通知栏文案由原生侧依据 events 自动组装）。
   */
  function updateSpeakerInfo(_callsign?: string, _address?: string) {
    /* no-op */
  }

  return {
    // state
    isPlaying,
    isMuted,
    hostMuted,
    audioStatus,
    // actions
    startAudio,
    stopAudio,
    toggleAudio,
    muteAudio,
    unmuteAudio,
    setVolume,
    setHostMuted,
    resumeAudio,
    updateSpeakerInfo
  }
})
