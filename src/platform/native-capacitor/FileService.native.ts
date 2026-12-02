import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { ExportFileData, IFileService, SaveFileResult } from '../interfaces/IFileService'
// @ts-ignore - legacy JS
import { sanitizeFilename } from '@/utils/urlUtils'

const NATIVE_SUBDIR = 'FmoLogs'

function toBlob(data: ExportFileData, mimeType: string): Blob {
  if (data instanceof Blob) return data
  if (typeof data === 'string') return new Blob([data], { type: mimeType })
  if (data instanceof Uint8Array) {
    const copied = new Uint8Array(data.byteLength)
    copied.set(data)
    return new Blob([copied], { type: mimeType })
  }
  return new Blob([data], { type: mimeType })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result
      if (typeof result !== 'string') {
        reject(new Error('FileReader result is not a string'))
        return
      }
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(reader.error || new Error('FileReader error'))
    reader.readAsDataURL(blob)
  })
}

export class NativeFileService implements IFileService {
  async saveFile(
    filename: string,
    data: ExportFileData,
    mimeType = 'application/octet-stream'
  ): Promise<SaveFileResult> {
    const platform: SaveFileResult['platform'] = 'android'
    const safeFilename = sanitizeFilename(filename)
    const relativePath = `${NATIVE_SUBDIR}/${safeFilename}`
    const base64 = await blobToBase64(toBlob(data, mimeType))

    try {
      const result = await Filesystem.writeFile({
        path: relativePath,
        data: base64,
        directory: Directory.Documents,
        recursive: true
      })
      return {
        platform,
        filename: safeFilename,
        savedPath: relativePath,
        uri: result.uri,
        displayPath: `文档/${relativePath}`
      }
    } catch (err) {
      console.warn('[NativeFileService] 写入 Documents 失败，回退到 Data 目录:', err)
      const result = await Filesystem.writeFile({
        path: relativePath,
        data: base64,
        directory: Directory.Data,
        recursive: true
      })
      return {
        platform,
        filename: safeFilename,
        savedPath: relativePath,
        uri: result.uri,
        displayPath: `应用目录/${relativePath}`
      }
    }
  }

  async shareFile(uri: string, filename: string): Promise<void> {
    if (!uri) return
    const safeFilename = sanitizeFilename(filename)
    await Share.share({
      title: `分享 ${safeFilename}`,
      files: [uri],
      dialogTitle: '选择分享方式'
    })
  }
}
