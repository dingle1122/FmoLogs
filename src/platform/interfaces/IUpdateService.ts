export interface AppVersionInfo {
  versionName: string
  versionCode: number
}

export interface UpdateProgressPayload {
  status: 'downloading' | 'installing' | 'error' | 'completed'
  percent: number
  downloadedBytes: number
  totalBytes: number
  message?: string
}

export interface IUpdateService {
  readonly isNativeSupported: boolean
  getCurrentVersion(): Promise<AppVersionInfo>
  downloadAndInstall(opts: { apkUrl: string; sha256?: string }): Promise<{ path?: string }>
  cancelUpdate(): Promise<{ cancelled: boolean }>
  installDownloadedUpdate(): Promise<{ path?: string }>
  onProgress(cb: (payload: UpdateProgressPayload) => void): Promise<() => Promise<void>>
}
