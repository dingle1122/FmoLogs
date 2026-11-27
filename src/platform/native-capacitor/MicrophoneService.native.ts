import { registerPlugin } from '@capacitor/core'
import type {
  IMicrophoneService,
  MicrophoneDevice,
  MicrophonePcmPayload
} from '../interfaces/IMicrophoneService'

interface FmoMicrophonePlugin {
  listDevices(): Promise<{ devices: MicrophoneDevice[] }>
  start(options: { deviceId?: string }): Promise<void>
  stop(): Promise<void>
  addListener(
    event: 'pcm',
    callback: (payload: { data: string; sampleRate: number; sampleOffset?: number }) => void
  ): Promise<{ remove: () => Promise<void> }>
}

const FmoMicrophone = registerPlugin<FmoMicrophonePlugin>('FmoMicrophone')

function decodeBase64Int16(base64: string): Int16Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
}

export class NativeMicrophoneService implements IMicrophoneService {
  readonly isNative = true

  async listDevices(): Promise<MicrophoneDevice[]> {
    const res = await FmoMicrophone.listDevices()
    return Array.isArray(res?.devices) ? res.devices : []
  }

  async start(options?: { deviceId?: string }): Promise<void> {
    await FmoMicrophone.start(options ?? {})
  }

  async stop(): Promise<void> {
    await FmoMicrophone.stop()
  }

  async onPcm(cb: (payload: MicrophonePcmPayload) => void): Promise<() => Promise<void>> {
    const handle = await FmoMicrophone.addListener('pcm', (raw) => {
      cb({
        samples: decodeBase64Int16(raw.data),
        sampleRate: raw.sampleRate,
        sampleOffset: raw.sampleOffset
      })
    })
    return async () => {
      await handle.remove()
    }
  }
}
