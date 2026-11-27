import type {
  AppVersionInfo,
  IUpdateService,
  UpdateProgressPayload
} from '../interfaces/IUpdateService'

/**
 * Web / Tauri 桌面端更新服务占位实现（为未来 Web 版本检测与 Tauri Updater 预留同级入口）。
 */
export class WebUpdateService implements IUpdateService {
  readonly isNativeSupported = false

  async getCurrentVersion(): Promise<AppVersionInfo> {
    const versionName = '2.0.0'
    return {
      versionName,
      versionCode: 20000
    }
  }

  async downloadAndInstall(): Promise<{ path?: string }> {
    throw new Error('当前平台暂不支持自动下载安装更新')
  }

  async cancelUpdate(): Promise<{ cancelled: boolean }> {
    return { cancelled: true }
  }

  async installDownloadedUpdate(): Promise<{ path?: string }> {
    throw new Error('当前平台暂不支持本地安装包升级')
  }

  async onProgress(_cb: (payload: UpdateProgressPayload) => void): Promise<() => Promise<void>> {
    return async () => {}
  }
}
