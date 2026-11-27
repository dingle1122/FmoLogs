import { createAppDataStore, type AppDataStore, type IKeyValueStorage } from '@fmologs/app-data'
import { getPlatform } from '@/platform'

export function createPlatformKvStorage(): IKeyValueStorage {
  const platform = getPlatform()
  return {
    getItem(key: string) {
      return platform.storage.get(key)
    },
    setItem(key: string, value: string) {
      return platform.storage.set(key, value)
    },
    removeItem(key: string) {
      return platform.storage.remove(key)
    }
  }
}

export function createBridgeAppData(storage?: IKeyValueStorage): AppDataStore {
  return createAppDataStore(storage ?? createPlatformKvStorage())
}
