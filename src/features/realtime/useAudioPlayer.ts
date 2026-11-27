import { computed, ref, watch } from 'vue'
import { FmoSourceClient } from '@fmologs/adapter-fmo'
import { useBridge, useSources } from '@/bridge'
import { getPlatform } from '@/platform'
import type { AudioPcmChunk, AudioStatus } from '@/platform/types/audio'

const playState = ref<AudioStatus>('idle')
const volume = ref(100)
const muted = ref(false)
let wired = false

function wireAudioService() {
  if (wired) return
  wired = true
  const audio = getPlatform().audio
  audio.onStatus((state) => {
    playState.value = state
  })
  audio.onMuteChanged((isMuted) => {
    muted.value = isMuted
  })
}

export function useAudioPlayer() {
  wireAudioService()
  const bridge = useBridge()
  const { primarySource } = useSources()

  const audioUrl = computed<string | null>(() => {
    const src = primarySource.value
    if (!src) return null
    const client = bridge.engine.connections.getClient(src.id)
    if (client instanceof FmoSourceClient) {
      return client.getAudioStreamUrl()
    }
    return null
  })

  async function loadPreferences(): Promise<void> {
    volume.value = await bridge.appData.preferences.getAudioVolume()
    await getPlatform().audio.setVolume(volume.value)
  }

  async function togglePlay(): Promise<void> {
    const audio = getPlatform().audio
    if (
      playState.value === 'playing' ||
      playState.value === 'connecting' ||
      playState.value === 'connected'
    ) {
      await audio.stop()
      await bridge.appData.preferences.setAudioPlaying(false)
      return
    }
    const url = audioUrl.value
    if (!url) return
    await audio.start({
      url,
      volumePercent: volume.value,
      muted: muted.value
    })
    await bridge.appData.preferences.setAudioPlaying(true)
  }

  async function stop(): Promise<void> {
    await getPlatform().audio.stop()
    await bridge.appData.preferences.setAudioPlaying(false)
  }

  async function setVolume(next: number): Promise<void> {
    const safe = await bridge.appData.preferences.setAudioVolume(next)
    volume.value = safe
    await getPlatform().audio.setVolume(safe)
  }

  async function toggleMute(): Promise<void> {
    muted.value = !muted.value
    await getPlatform().audio.setMuted(muted.value)
  }

  function subscribePcm(cb: (chunk: AudioPcmChunk) => void): Promise<() => Promise<void>> {
    return getPlatform().audio.onPcmChunk(cb)
  }

  watch(audioUrl, async (nextUrl, prevUrl) => {
    if (nextUrl !== prevUrl && playState.value === 'playing') {
      if (nextUrl) {
        await getPlatform().audio.stop()
        await getPlatform().audio.start({
          url: nextUrl,
          volumePercent: volume.value,
          muted: muted.value
        })
      } else {
        await getPlatform().audio.stop()
      }
    }
  })

  return {
    playState,
    volume,
    muted,
    audioUrl,
    loadPreferences,
    togglePlay,
    stop,
    setVolume,
    toggleMute,
    subscribePcm
  }
}
