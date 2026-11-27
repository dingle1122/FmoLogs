import type { IKeyValueStorage } from '../storagePort'

export const LOCATION_KEYS = {
  ENABLED: 'fmo_location_report_enabled',
  INTERVAL: 'fmo_location_report_interval'
} as const

export const LOCATION_INTERVAL_OPTIONS = [
  10, 15, 30, 60, 120, 180, 300, 600, 900, 1200, 1800
] as const
export const DEFAULT_LOCATION_INTERVAL_SECONDS = 600

export interface LocationConfig {
  enabled: boolean
  intervalSeconds: number
}

function normalizeInterval(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 10) return DEFAULT_LOCATION_INTERVAL_SECONDS
  return Math.min(3600, Math.round(seconds))
}

export class LocationRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async load(): Promise<LocationConfig> {
    const [enabledRaw, intervalRaw] = await Promise.all([
      this.storage.getItem(LOCATION_KEYS.ENABLED),
      this.storage.getItem(LOCATION_KEYS.INTERVAL)
    ])
    const enabled = enabledRaw === 'true'
    const parsedInterval =
      intervalRaw !== null ? Number(intervalRaw) : DEFAULT_LOCATION_INTERVAL_SECONDS
    return {
      enabled,
      intervalSeconds: normalizeInterval(parsedInterval)
    }
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await this.storage.setItem(LOCATION_KEYS.ENABLED, enabled ? 'true' : 'false')
  }

  async setIntervalSeconds(seconds: number): Promise<number> {
    const safe = normalizeInterval(seconds)
    await this.storage.setItem(LOCATION_KEYS.INTERVAL, String(safe))
    return safe
  }
}
