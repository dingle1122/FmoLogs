export interface MicrophoneDevice {
  deviceId: string
  label: string
  type?: string
}

export interface MicrophonePcmPayload {
  samples: Int16Array
  sampleRate: number
  sampleOffset?: number
}

export interface IMicrophoneService {
  readonly isNative: boolean
  listDevices(): Promise<MicrophoneDevice[]>
  start(options?: { deviceId?: string }): Promise<void>
  stop(): Promise<void>
  onPcm(cb: (payload: MicrophonePcmPayload) => void): Promise<() => Promise<void>>
}
