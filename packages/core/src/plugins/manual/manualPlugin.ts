import type {
  ConnectionSnapshot,
  RawQsoInput,
  SourceCapabilities,
  SourceConfig
} from '../../domain/qso/types'
import type { IQsoPlugin, ISourceClient, PluginRegisterApi } from '../types'

export const MANUAL_CAPABILITIES: SourceCapabilities = {
  qsoSync: false,
  realtimeEvents: false,
  stationControl: false,
  messaging: false,
  audioStream: false,
  deviceConfig: false,
  manualEntry: true
}

export class ManualSourceClient implements ISourceClient {
  readonly sourceId: string
  readonly type = 'manual' as const
  readonly capabilities: SourceCapabilities = MANUAL_CAPABILITIES
  private state: ConnectionSnapshot

  constructor(source: SourceConfig) {
    this.sourceId = source.id
    this.state = {
      sourceId: source.id,
      type: 'manual',
      status: 'connected',
      updatedAt: Date.now()
    }
  }

  getState(): ConnectionSnapshot {
    return { ...this.state }
  }

  onStateChange(_listener: (state: ConnectionSnapshot) => void): () => void {
    return () => {}
  }

  async connect(): Promise<void> {
    this.state = { ...this.state, status: 'connected', updatedAt: Date.now() }
  }

  async disconnect(): Promise<void> {
    this.state = { ...this.state, status: 'disconnected', updatedAt: Date.now() }
  }

  async dispose(): Promise<void> {
    await this.disconnect()
  }
}

export interface ManualQsoEntryInput {
  fromCallsign: string
  toCallsign: string
  timestamp?: number
  fromGrid?: string
  toGrid?: string
  freqHz?: number | null
  mode?: string
  relayName?: string
  relayAdmin?: string
  comment?: string
}

export function buildManualQsoRawInput(entry: ManualQsoEntryInput): RawQsoInput {
  return {
    timestamp: entry.timestamp ?? Math.floor(Date.now() / 1000),
    fromCallsign: entry.fromCallsign,
    toCallsign: entry.toCallsign,
    fromGrid: entry.fromGrid ?? '',
    toGrid: entry.toGrid ?? '',
    freqHz: entry.freqHz ?? null,
    mode: entry.mode ?? 'FM',
    relayName: entry.relayName ?? '',
    relayAdmin: entry.relayAdmin ?? '',
    comment: entry.comment ?? ''
  }
}

export function createManualPlugin(): IQsoPlugin {
  return {
    name: '@fmologs/plugin-manual',
    register(api: PluginRegisterApi) {
      api.registerSourceClientFactory({
        type: 'manual',
        create(source: SourceConfig) {
          return new ManualSourceClient(source)
        }
      })
    }
  }
}
