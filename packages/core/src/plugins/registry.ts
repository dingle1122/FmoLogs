import { DedupPolicyRegistry } from '../domain/qso/dedupPolicies'
import type { IDedupPolicy, SourceType } from '../domain/qso/types'
import type {
  IQsoExporter,
  IQsoImporter,
  IQsoPlugin,
  PluginRegisterApi,
  SourceClientFactory
} from './types'

export class PluginRegistry {
  readonly dedupPolicies = new DedupPolicyRegistry()
  private readonly exporters = new Map<string, IQsoExporter>()
  private readonly importers = new Map<string, IQsoImporter>()
  private readonly clientFactories = new Map<string, SourceClientFactory>()
  private readonly installedPlugins = new Set<string>()

  use(plugin: IQsoPlugin): void {
    if (this.installedPlugins.has(plugin.name)) {
      return
    }
    const api: PluginRegisterApi = {
      registerDedupPolicy: (policy: IDedupPolicy) => this.dedupPolicies.register(policy),
      registerExporter: (exporter: IQsoExporter) => {
        this.exporters.set(exporter.id, exporter)
      },
      registerImporter: (importer: IQsoImporter) => {
        this.importers.set(importer.id, importer)
      },
      registerSourceClientFactory: (factory: SourceClientFactory) => {
        this.clientFactories.set(factory.type, factory)
      }
    }
    plugin.register(api)
    this.installedPlugins.add(plugin.name)
  }

  getExporter(id: string): IQsoExporter | undefined {
    return this.exporters.get(id)
  }

  listExporters(): IQsoExporter[] {
    return Array.from(this.exporters.values())
  }

  getImporter(id: string): IQsoImporter | undefined {
    return this.importers.get(id)
  }

  listImporters(): IQsoImporter[] {
    return Array.from(this.importers.values())
  }

  getSourceClientFactory(type: SourceType): SourceClientFactory | undefined {
    return this.clientFactories.get(type)
  }

  listInstalledPlugins(): string[] {
    return Array.from(this.installedPlugins)
  }
}
