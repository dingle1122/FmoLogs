import type { ExportFileData, IFileService, SaveFileResult } from '../interfaces/IFileService'
// @ts-ignore - legacy JS
import { sanitizeFilename } from '@/utils/urlUtils'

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

export class WebFileService implements IFileService {
  async saveFile(
    filename: string,
    data: ExportFileData,
    mimeType = 'application/octet-stream'
  ): Promise<SaveFileResult> {
    const safeFilename = sanitizeFilename(filename)
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      return { platform: 'web', filename: safeFilename }
    }

    const blob = toBlob(data, mimeType)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = safeFilename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    setTimeout(() => {
      link.remove()
      URL.revokeObjectURL(url)
    }, 10000)

    return {
      platform: 'web',
      filename: safeFilename
    }
  }
}
