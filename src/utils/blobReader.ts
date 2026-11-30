/**
 * Chrome 51 兼容的 Blob/File 读取工具：
 * `Blob.prototype.arrayBuffer()` / `.text()` 仅 Chrome 76+ 支持，老内核自动回退 FileReader。
 */
export function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer()
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader is not supported'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result)
      } else {
        reject(new Error('Failed to read blob as ArrayBuffer'))
      }
    }
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'))
    reader.readAsArrayBuffer(blob)
  })
}

export function readBlobAsText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text()
  }
  return new Promise<string>((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader is not supported'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob as text'))
    reader.readAsText(blob)
  })
}
