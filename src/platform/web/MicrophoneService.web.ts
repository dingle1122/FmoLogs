import type {
  IMicrophoneService,
  MicrophoneDevice,
  MicrophonePcmPayload
} from '../interfaces/IMicrophoneService'

/**
 * Web / Tauri 桌面端麦克风服务（基于 navigator.mediaDevices + Web Audio API）。
 */
export class WebMicrophoneService implements IMicrophoneService {
  readonly isNative = false
  private stream: MediaStream | null = null
  private audioCtx: AudioContext | null = null
  private processor: ScriptProcessorNode | null = null
  private readonly listeners = new Set<(payload: MicrophonePcmPayload) => void>()
  private sampleOffset = 0

  async listDevices(): Promise<MicrophoneDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return []
    }
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `麦克风 ${idx + 1}`,
        type: 'web'
      }))
  }

  async start(options?: { deviceId?: string }): Promise<void> {
    await this.stop()
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持麦克风采集')
    }
    const constraints: MediaStreamConstraints = {
      audio: options?.deviceId ? { deviceId: { exact: options.deviceId } } : true
    }
    this.stream = await navigator.mediaDevices.getUserMedia(constraints)
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    this.audioCtx = new AudioCtx()
    const source = this.audioCtx.createMediaStreamSource(this.stream)
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1)
    this.sampleOffset = 0

    this.processor.onaudioprocess = (ev) => {
      const floatData = ev.inputBuffer.getChannelData(0)
      const samples = new Int16Array(floatData.length)
      for (let i = 0; i < floatData.length; i++) {
        const clamped = Math.max(-1, Math.min(1, floatData[i] ?? 0))
        samples[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
      }
      const payload: MicrophonePcmPayload = {
        samples,
        sampleRate: this.audioCtx?.sampleRate ?? 44100,
        sampleOffset: this.sampleOffset
      }
      this.sampleOffset += samples.length
      for (const cb of this.listeners) {
        try {
          cb(payload)
        } catch {
          /* ignore */
        }
      }
    }

    source.connect(this.processor)
    this.processor.connect(this.audioCtx.destination)
  }

  async stop(): Promise<void> {
    if (this.processor) {
      this.processor.disconnect()
      this.processor.onaudioprocess = null
      this.processor = null
    }
    if (this.audioCtx) {
      await this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop()
      }
      this.stream = null
    }
  }

  async onPcm(cb: (payload: MicrophonePcmPayload) => void): Promise<() => Promise<void>> {
    this.listeners.add(cb)
    return async () => {
      this.listeners.delete(cb)
    }
  }
}
