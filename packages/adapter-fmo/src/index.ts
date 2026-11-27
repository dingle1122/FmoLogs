import {
  CoreError,
  type EngineHostHooks,
  type IQsoPlugin,
  type PluginRegisterApi,
  type SourceConfig
} from '@fmologs/qso-core'
import {
  createFmoBackupImporter,
  createFmoDbExporter,
  createFmoZipExporter,
  type SqlJsLike,
  type SqlJsLoader
} from './backup/fmoBackupCodec'
import { FmoSourceClient, type FmoClientOptions } from './client/FmoSourceClient'

export const ADAPTER_FMO_VERSION = '2.0.0'

export * from './normalizer'
export * from './client/FmoSourceClient'
export * from './capabilities/stationControl'
export * from './capabilities/messaging'
export * from './capabilities/deviceConfig'
export * from './backup/zipCodec'
export * from './backup/fmoBackupCodec'
export * from './backup/backupDownload'

export interface FmoPluginOptions {
  clientOptions?: FmoClientOptions
  loadSqlJs?: SqlJsLoader
}

export function createFmoPlugin(options: FmoPluginOptions = {}): IQsoPlugin {
  return {
    name: '@fmologs/adapter-fmo',
    register(api: PluginRegisterApi) {
      api.registerSourceClientFactory({
        type: 'fmo',
        create(source: SourceConfig, hooks: EngineHostHooks) {
          return new FmoSourceClient(source, hooks, options.clientOptions)
        }
      })

      if (options.loadSqlJs) {
        api.registerImporter(createFmoBackupImporter(options.loadSqlJs))
        api.registerExporter(createFmoDbExporter(options.loadSqlJs))
        api.registerExporter(createFmoZipExporter(options.loadSqlJs))
      }
    }
  }
}

export function createSqlJsLoaderFromHooks(hooks: EngineHostHooks): SqlJsLoader {
  return async () => {
    if (!hooks.loadSqlJs) {
      throw new CoreError('ERR_HOST_HOOK_MISSING', { hook: 'loadSqlJs' })
    }
    return (await hooks.loadSqlJs()) as SqlJsLike
  }
}
