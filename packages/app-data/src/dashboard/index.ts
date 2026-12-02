import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const DASHBOARD_KEYS = {
  CONFIG: 'fmo_dashboard_config',
  LEGACY_LAYOUT: 'fmo_dashboard_layout',
  LEGACY_HERO_ELEMENTS: 'fmo_dashboard_hero_elements',
  LEGACY_STATION_INFO_LAYOUT: 'fmo_dashboard_station_info_layout'
} as const

export const DASHBOARD_PANEL_IDS = [
  'reachability-info',
  'recent-speaking',
  'speaking-history',
  'today-contacts'
] as const

export const DASHBOARD_STATION_INFO_CARD_IDS = [
  'station',
  'contact-stats',
  'device',
  'radio-setup',
  'coordinate',
  'grid',
  'screen-mode',
  'audio-control'
] as const

export const DASHBOARD_HERO_ELEMENT_IDS = [
  'local-time',
  'utc-time',
  'watermark',
  'callsign',
  'contact-meta',
  'server-name',
  'grid',
  'address',
  'geo',
  'duration'
] as const

export type DashboardPanelId = (typeof DASHBOARD_PANEL_IDS)[number]
export type DashboardStationInfoCardId = (typeof DASHBOARD_STATION_INFO_CARD_IDS)[number]
export type DashboardHeroElementId = (typeof DASHBOARD_HERO_ELEMENT_IDS)[number]

export interface DashboardPanelLayout {
  id: DashboardPanelId
  visible: boolean
}

export interface DashboardStationInfoCardLayout {
  id: DashboardStationInfoCardId
  visible: boolean
}

export type DashboardHeroElementVisibility = Record<DashboardHeroElementId, boolean>

export interface DashboardConfig {
  layout: DashboardPanelLayout[]
  stationInfoLayout: DashboardStationInfoCardLayout[]
  heroElements: DashboardHeroElementVisibility
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardPanelLayout[] = DASHBOARD_PANEL_IDS.map((id) => ({
  id,
  visible: true
}))

export const DEFAULT_DASHBOARD_STATION_INFO_LAYOUT: DashboardStationInfoCardLayout[] =
  DASHBOARD_STATION_INFO_CARD_IDS.map((id) => ({ id, visible: true }))

export const DEFAULT_DASHBOARD_HERO_ELEMENTS: DashboardHeroElementVisibility = {
  'local-time': true,
  'utc-time': true,
  watermark: true,
  callsign: true,
  'contact-meta': true,
  'server-name': true,
  grid: true,
  address: true,
  geo: true,
  duration: true
}

const LayoutItemSchema = z.object({
  id: z.string(),
  visible: z.boolean()
})

function normalizeOrderedLayout<T extends string>(
  raw: unknown,
  validIds: readonly T[]
): Array<{ id: T; visible: boolean }> {
  const validSet = new Set<string>(validIds)
  const seen = new Set<string>()
  const result: Array<{ id: T; visible: boolean }> = []

  if (Array.isArray(raw)) {
    for (const item of raw) {
      const parsed = LayoutItemSchema.safeParse(item)
      if (!parsed.success) continue
      if (!validSet.has(parsed.data.id) || seen.has(parsed.data.id)) continue
      seen.add(parsed.data.id)
      result.push({ id: parsed.data.id as T, visible: parsed.data.visible })
    }
  }

  for (const id of validIds) {
    if (!seen.has(id)) {
      result.push({ id, visible: true })
    }
  }
  return result
}

function normalizeHeroElements(raw: unknown): DashboardHeroElementVisibility {
  const result: DashboardHeroElementVisibility = { ...DEFAULT_DASHBOARD_HERO_ELEMENTS }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>
    for (const id of DASHBOARD_HERO_ELEMENT_IDS) {
      if (typeof obj[id] === 'boolean') {
        result[id] = obj[id] as boolean
      }
    }
  }
  return result
}

function tryParseJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export class DashboardRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async load(): Promise<DashboardConfig> {
    const unifiedRaw = await this.storage.getItem(DASHBOARD_KEYS.CONFIG)
    if (unifiedRaw) {
      const parsed = tryParseJson(unifiedRaw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>
        return {
          layout: normalizeOrderedLayout(obj.layout, DASHBOARD_PANEL_IDS),
          stationInfoLayout: normalizeOrderedLayout(
            obj.stationInfoLayout,
            DASHBOARD_STATION_INFO_CARD_IDS
          ),
          heroElements: normalizeHeroElements(obj.heroElements)
        }
      }
    }

    // 检查是否存在 LEGACY_DASHBOARD_* 旧键并自动迁移合并
    const [legacyLayoutRaw, legacyHeroRaw, legacyStationRaw] = await Promise.all([
      this.storage.getItem(DASHBOARD_KEYS.LEGACY_LAYOUT),
      this.storage.getItem(DASHBOARD_KEYS.LEGACY_HERO_ELEMENTS),
      this.storage.getItem(DASHBOARD_KEYS.LEGACY_STATION_INFO_LAYOUT)
    ])

    const migrated: DashboardConfig = {
      layout: normalizeOrderedLayout(tryParseJson(legacyLayoutRaw), DASHBOARD_PANEL_IDS),
      stationInfoLayout: normalizeOrderedLayout(
        tryParseJson(legacyStationRaw),
        DASHBOARD_STATION_INFO_CARD_IDS
      ),
      heroElements: normalizeHeroElements(tryParseJson(legacyHeroRaw))
    }

    if (legacyLayoutRaw || legacyHeroRaw || legacyStationRaw) {
      await this.save(migrated)
      await Promise.all([
        this.storage.removeItem(DASHBOARD_KEYS.LEGACY_LAYOUT),
        this.storage.removeItem(DASHBOARD_KEYS.LEGACY_HERO_ELEMENTS),
        this.storage.removeItem(DASHBOARD_KEYS.LEGACY_STATION_INFO_LAYOUT)
      ])
    }

    return migrated
  }

  async save(config: DashboardConfig): Promise<DashboardConfig> {
    const normalized: DashboardConfig = {
      layout: normalizeOrderedLayout(config.layout, DASHBOARD_PANEL_IDS),
      stationInfoLayout: normalizeOrderedLayout(
        config.stationInfoLayout,
        DASHBOARD_STATION_INFO_CARD_IDS
      ),
      heroElements: normalizeHeroElements(config.heroElements)
    }
    await this.storage.setItem(DASHBOARD_KEYS.CONFIG, JSON.stringify(normalized))
    return normalized
  }

  async reset(): Promise<DashboardConfig> {
    const defaults: DashboardConfig = {
      layout: DEFAULT_DASHBOARD_LAYOUT.map((i) => ({ ...i })),
      stationInfoLayout: DEFAULT_DASHBOARD_STATION_INFO_LAYOUT.map((i) => ({ ...i })),
      heroElements: { ...DEFAULT_DASHBOARD_HERO_ELEMENTS }
    }
    return this.save(defaults)
  }
}
