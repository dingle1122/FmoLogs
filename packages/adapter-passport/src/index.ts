import type {
  EngineHostHooks,
  IQsoPlugin,
  PluginRegisterApi,
  SourceConfig
} from '@fmologs/qso-core'
import { PassportSourceClient, type PassportClientOptions } from './client/PassportSourceClient'

export const ADAPTER_PASSPORT_VERSION = '2.0.1'

export * from './types'
export * from './normalizer'
export * from './client/PassportHttpClient'
export * from './client/PassportSourceClient'
export * from './capabilities/stationControl'
export * from './capabilities/muteControl'

export interface PassportPluginOptions {
  clientOptions?: PassportClientOptions
}

export function createPassportPlugin(options: PassportPluginOptions = {}): IQsoPlugin {
  return {
    name: '@fmologs/adapter-passport',
    register(api: PluginRegisterApi) {
      api.registerSourceClientFactory({
        type: 'passport',
        create(source: SourceConfig, hooks: EngineHostHooks) {
          return new PassportSourceClient(source, hooks, options.clientOptions)
        }
      })
    }
  }
}
