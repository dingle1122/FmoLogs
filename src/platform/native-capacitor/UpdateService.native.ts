import { registerPlugin } from '@capacitor/core'
import type {
  AppVersionInfo,
  IUpdateService,
  UpdateProgressPayload
} from '../interfaces/IUpdateService'

interface FmoUpdaterPlugin {
  getCurrentVersion(): Promise<AppVersionInfo>
  downloadAndInstall(opts: { apkUrl: string; sha256?: string }): Promise<{ path: string }>
  cancelUpdate(): Promise<{ cancelled: boolean }>
  installDownloadedUpdate(): Promise<{ path: string }>
  addListener(
    eventName: 'progress',
    cb: (payload: UpdateProgressPayload) => void
  ): Promise<{ remove: () => Promise<void> }>
}

const FmoUpdater = registerPlugin<FmoUpdaterPlugin>('FmoUpdater')

export class NativeUpdateService implements IUpdateService {
  readonly isNativeSupported = true

  async getCurrentVersion(): Promise<AppVersionInfo> {
    return FmoUpdater.getCurrentVersion()
  }

  async downloadAndInstall(opts: { apkUrl: string; sha256?: string }): Promise<{ path?: string }> {
    return FmoUpdater.downloadAndInstall(opts)
  }

  async cancelUpdate(): Promise<{ cancelled: boolean }> {
    return FmoUpdater.cancelUpdate()
  }

  async installDownloadedUpdate(): Promise<{ path?: string }> {
    return FmoUpdater.installDownloadedUpdate()
  }

  async onProgress(cb: (payload: UpdateProgressPayload) => void): Promise<() => Promise<void>> {
    const handle = await FmoUpdater.addListener('progress', cb)
    return async () => {
      await handle.remove()
    }
  }
}
