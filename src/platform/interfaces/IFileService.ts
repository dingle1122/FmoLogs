export type ExportFileData = Blob | Uint8Array | ArrayBuffer | string

export interface SaveFileResult {
  platform: 'web' | 'android' | 'ios'
  filename: string
  savedPath?: string
  uri?: string
  displayPath?: string
}

/**
 * 文件导出与系统分享平台抽象接口。
 * - Web / Tauri：通过 Blob + <a> 触发浏览器下载
 * - Native (Capacitor Android/iOS)：静默写入 Documents/FmoLogs（失败回退应用数据目录）
 */
export interface IFileService {
  saveFile(filename: string, data: ExportFileData, mimeType?: string): Promise<SaveFileResult>
  shareFile?(uri: string, filename: string): Promise<void>
}
