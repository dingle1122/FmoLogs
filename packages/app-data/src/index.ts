import { AprsRepository } from './aprs'
import { CacheRepository } from './cache'
import { DashboardRepository } from './dashboard'
import { LocationRepository } from './location'
import { NavigationRepository } from './navigation'
import { PreferencesRepository } from './preferences'
import { SpeakingHistoryRepository } from './preferences/speakingHistory'
import type { IKeyValueStorage } from './storagePort'
import { ThemeRepository } from './theme'

export const APP_DATA_VERSION = '2.0.0'

export { MemoryKeyValueStorage, type IKeyValueStorage } from './storagePort'
export * from './preferences'
export * from './preferences/speakingHistory'
export * from './navigation'
export * from './theme'
export * from './dashboard'
export * from './aprs'
export * from './location'
export * from './cache'

export interface AppDataStore {
  preferences: PreferencesRepository
  speakingHistory: SpeakingHistoryRepository
  navigation: NavigationRepository
  theme: ThemeRepository
  dashboard: DashboardRepository
  aprs: AprsRepository
  location: LocationRepository
  cache: CacheRepository
}

export function createAppDataStore(storage: IKeyValueStorage): AppDataStore {
  return {
    preferences: new PreferencesRepository(storage),
    speakingHistory: new SpeakingHistoryRepository(storage),
    navigation: new NavigationRepository(storage),
    theme: new ThemeRepository(storage),
    dashboard: new DashboardRepository(storage),
    aprs: new AprsRepository(storage),
    location: new LocationRepository(storage),
    cache: new CacheRepository(storage)
  }
}
