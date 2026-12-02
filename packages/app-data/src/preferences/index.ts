import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const PREF_KEYS = {
  AUDIO_VOLUME: 'fmo_audio_volume',
  AUDIO_PLAYING: 'fmo_audio_playing',
  PRIORITIZE_TODAY: 'fmo_prioritize_today',
  VIEW_SCOPE: 'fmo_view_scope',
  LOCALE: 'fmo_locale'
} as const

export const LOCALE_PREFERENCES = ['auto', 'zh-CN', 'en-US'] as const
export type LocalePreference = (typeof LOCALE_PREFERENCES)[number]
export const LocalePreferenceSchema = z.enum(LOCALE_PREFERENCES)

export const ViewScopeSchema = z.object({
  primarySourceId: z.string().min(1).nullable(),
  selectedSourceIds: z.array(z.string().min(1)),
  multiSelectMode: z.boolean()
})

export type ViewScopeState = z.infer<typeof ViewScopeSchema>

export interface PreferencesState {
  audioVolume: number
  audioPlaying: boolean
  prioritizeToday: boolean
  viewScope: ViewScopeState
  locale: LocalePreference
}

export const DEFAULT_VIEW_SCOPE: ViewScopeState = {
  primarySourceId: null,
  selectedSourceIds: [],
  multiSelectMode: false
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 100
  return Math.max(0, Math.min(200, Math.round(value)))
}

export class PreferencesRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async getAudioVolume(): Promise<number> {
    const raw = await this.storage.getItem(PREF_KEYS.AUDIO_VOLUME)
    if (raw === null) return 100
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? clampVolume(parsed) : 100
  }

  async setAudioVolume(volume: number): Promise<number> {
    const safe = clampVolume(volume)
    await this.storage.setItem(PREF_KEYS.AUDIO_VOLUME, String(safe))
    return safe
  }

  async getAudioPlaying(): Promise<boolean> {
    const raw = await this.storage.getItem(PREF_KEYS.AUDIO_PLAYING)
    return raw === 'true'
  }

  async setAudioPlaying(playing: boolean): Promise<void> {
    await this.storage.setItem(PREF_KEYS.AUDIO_PLAYING, playing ? 'true' : 'false')
  }

  async getPrioritizeToday(): Promise<boolean> {
    const raw = await this.storage.getItem(PREF_KEYS.PRIORITIZE_TODAY)
    return raw === 'true'
  }

  async setPrioritizeToday(enabled: boolean): Promise<void> {
    await this.storage.setItem(PREF_KEYS.PRIORITIZE_TODAY, enabled ? 'true' : 'false')
  }

  async getViewScope(): Promise<ViewScopeState> {
    const raw = await this.storage.getItem(PREF_KEYS.VIEW_SCOPE)
    if (!raw) return { ...DEFAULT_VIEW_SCOPE, selectedSourceIds: [] }
    try {
      const parsed = ViewScopeSchema.safeParse(JSON.parse(raw))
      if (parsed.success) {
        return parsed.data
      }
    } catch {
      /* ignore invalid JSON */
    }
    return { ...DEFAULT_VIEW_SCOPE, selectedSourceIds: [] }
  }

  async setViewScope(scope: ViewScopeState): Promise<ViewScopeState> {
    const uniqueSelected = Array.from(
      new Set(scope.selectedSourceIds.map((id) => id.trim()).filter(Boolean))
    )
    const normalized: ViewScopeState = {
      primarySourceId: scope.primarySourceId?.trim() || null,
      selectedSourceIds: uniqueSelected,
      multiSelectMode: Boolean(scope.multiSelectMode)
    }
    ViewScopeSchema.parse(normalized)
    await this.storage.setItem(PREF_KEYS.VIEW_SCOPE, JSON.stringify(normalized))
    return normalized
  }

  async getLocale(): Promise<LocalePreference> {
    const raw = await this.storage.getItem(PREF_KEYS.LOCALE)
    const parsed = LocalePreferenceSchema.safeParse(raw)
    return parsed.success ? parsed.data : 'auto'
  }

  async setLocale(locale: LocalePreference): Promise<LocalePreference> {
    const parsed = LocalePreferenceSchema.parse(locale)
    await this.storage.setItem(PREF_KEYS.LOCALE, parsed)
    return parsed
  }

  async loadAll(): Promise<PreferencesState> {
    const [audioVolume, audioPlaying, prioritizeToday, viewScope, locale] = await Promise.all([
      this.getAudioVolume(),
      this.getAudioPlaying(),
      this.getPrioritizeToday(),
      this.getViewScope(),
      this.getLocale()
    ])
    return { audioVolume, audioPlaying, prioritizeToday, viewScope, locale }
  }
}
