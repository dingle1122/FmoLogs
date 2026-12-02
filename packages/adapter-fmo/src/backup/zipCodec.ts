import { CoreError } from '@fmologs/qso-core'

const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CENTRAL_DIR_SIGNATURE = 0x02014b50
const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50
const ZIP_STORE_METHOD = 0
const ZIP_DEFLATE_METHOD = 8

export interface ZipEntry {
  name: string
  data: Uint8Array
}

export interface ExtractZipOptions {
  maxEntryBytes?: number
  maxTotalBytes?: number
}

export const DEFAULT_MAX_ZIP_ENTRY_BYTES = 100 * 1024 * 1024 // 100 MB
export const DEFAULT_MAX_ZIP_TOTAL_BYTES = 256 * 1024 * 1024 // 256 MB

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear())
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f)
  const dosDate =
    (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f)
  return { dosTime, dosDate }
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const p of parts) total += p.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

export function isZipBuffer(data: Uint8Array): boolean {
  if (data.length < 4 || data[0] !== 0x50 || data[1] !== 0x4b) return false
  const b2 = data[2]
  const b3 = data[3]
  return (
    (b2 === 0x03 && b3 === 0x04) || (b2 === 0x05 && b3 === 0x06) || (b2 === 0x07 && b3 === 0x08)
  )
}

/**
 * 打包无压缩（STORE）标准 ZIP 字节流。
 */
export function createStoreZip(entries: ZipEntry[], date = new Date()): Uint8Array {
  const encoder = new TextEncoder()
  const { dosTime, dosDate } = dosDateTime(date)
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let localOffset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const checksum = crc32(entry.data)
    const size = entry.data.length

    const localHeader = new Uint8Array(30)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, ZIP_LOCAL_FILE_SIGNATURE, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 flag
    lv.setUint16(8, ZIP_STORE_METHOD, true)
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, checksum, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)

    localParts.push(localHeader, nameBytes, entry.data)

    const centralHeader = new Uint8Array(46)
    const cv = new DataView(centralHeader.buffer)
    cv.setUint32(0, ZIP_CENTRAL_DIR_SIGNATURE, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, ZIP_STORE_METHOD, true)
    cv.setUint16(12, dosTime, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, checksum, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, localOffset, true)

    centralParts.push(centralHeader, nameBytes)
    localOffset += localHeader.length + nameBytes.length + size
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, ZIP_EOCD_SIGNATURE, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, localOffset, true)
  ev.setUint16(20, 0, true)

  return concatBytes([...localParts, ...centralParts, eocd])
}

async function inflateRawBytes(
  compressed: Uint8Array,
  maxBytes: number = DEFAULT_MAX_ZIP_ENTRY_BYTES
): Promise<Uint8Array> {
  const DS = (globalThis as { DecompressionStream?: new (format: string) => any })
    .DecompressionStream
  if (!DS) {
    throw new CoreError('ERR_ZIP_UNSUPPORTED_METHOD', { method: ZIP_DEFLATE_METHOD })
  }

  let stream: any
  try {
    stream = new DS('deflate-raw')
  } catch {
    throw new CoreError('ERR_ZIP_UNSUPPORTED_METHOD', { method: ZIP_DEFLATE_METHOD })
  }

  const writer = stream.writable.getWriter()
  const reader = stream.readable.getReader()

  const writePromise = (async () => {
    try {
      await writer.write(compressed)
      await writer.close()
    } catch {
      /* handled by reader or abort */
    }
  })()

  const chunks: Uint8Array[] = []
  let totalRead = 0

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (value) {
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
        totalRead += chunk.byteLength
        if (totalRead > maxBytes) {
          await reader.cancel().catch(() => {})
          await writer.abort().catch(() => {})
          throw new CoreError('ERR_ZIP_INVALID')
        }
        chunks.push(chunk)
      }
    }
    await writePromise
    return concatBytes(chunks)
  } catch (err) {
    await reader.cancel().catch(() => {})
    await writer.abort().catch(() => {})
    if (err instanceof CoreError) throw err
    throw new CoreError('ERR_ZIP_INVALID')
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* ignore */
    }
    try {
      writer.releaseLock()
    } catch {
      /* ignore */
    }
  }
}

function findEocdOffset(zipBytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, zipBytes.length - 65557)
  for (let i = zipBytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === ZIP_EOCD_SIGNATURE) {
      const commentLen = view.getUint16(i + 20, true)
      if (i + 22 + commentLen === zipBytes.length) {
        return i
      }
    }
  }
  return -1
}

/**
 * 解析 ZIP 中的全部文件条目（支持 STORE=0 与 DEFLATE=8）。
 */
export async function extractZipEntries(
  zipBytes: Uint8Array,
  options: ExtractZipOptions = {}
): Promise<ZipEntry[]> {
  const maxEntryBytes = options.maxEntryBytes ?? DEFAULT_MAX_ZIP_ENTRY_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_ZIP_TOTAL_BYTES
  const decoder = new TextDecoder('utf-8')
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength)

  const eocdOffset = findEocdOffset(zipBytes, view)
  if (eocdOffset === -1) {
    throw new CoreError('ERR_ZIP_INVALID')
  }

  const entryCount = view.getUint16(eocdOffset + 10, true)
  let centralOffset = view.getUint32(eocdOffset + 16, true)
  const entries: ZipEntry[] = []
  let totalUncompressed = 0

  for (let i = 0; i < entryCount; i++) {
    if (centralOffset + 46 > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    if (view.getUint32(centralOffset, true) !== ZIP_CENTRAL_DIR_SIGNATURE) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const method = view.getUint16(centralOffset + 10, true)
    const expectedCrc32 = view.getUint32(centralOffset + 16, true)
    const compressedSize = view.getUint32(centralOffset + 20, true)
    const uncompressedSize = view.getUint32(centralOffset + 24, true)
    const nameLen = view.getUint16(centralOffset + 28, true)
    const extraLen = view.getUint16(centralOffset + 30, true)
    const commentLen = view.getUint16(centralOffset + 32, true)
    const localHeaderOffset = view.getUint32(centralOffset + 42, true)

    if (centralOffset + 46 + nameLen + extraLen + commentLen > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const name = decoder.decode(zipBytes.subarray(centralOffset + 46, centralOffset + 46 + nameLen))
    centralOffset += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (method !== ZIP_STORE_METHOD && method !== ZIP_DEFLATE_METHOD) {
      throw new CoreError('ERR_ZIP_UNSUPPORTED_METHOD', { method, name })
    }

    if (uncompressedSize > maxEntryBytes || totalUncompressed + uncompressedSize > maxTotalBytes) {
      throw new CoreError('ERR_ZIP_INVALID')
    }

    if (localHeaderOffset + 30 > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    if (view.getUint32(localHeaderOffset, true) !== ZIP_LOCAL_FILE_SIGNATURE) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compressedSize > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const rawSlice = zipBytes.slice(dataStart, dataStart + compressedSize)
    const entryBudget = Math.min(maxEntryBytes, maxTotalBytes - totalUncompressed)
    const data =
      method === ZIP_DEFLATE_METHOD ? await inflateRawBytes(rawSlice, entryBudget) : rawSlice

    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc32) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    totalUncompressed += data.length
    if (totalUncompressed > maxTotalBytes) {
      throw new CoreError('ERR_ZIP_INVALID')
    }

    entries.push({ name, data })
  }

  return entries
}

/**
 * 解析无压缩（STORE）ZIP 中的全部文件条目。
 */
export function extractStoreZip(zipBytes: Uint8Array, options: ExtractZipOptions = {}): ZipEntry[] {
  const maxEntryBytes = options.maxEntryBytes ?? DEFAULT_MAX_ZIP_ENTRY_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_ZIP_TOTAL_BYTES
  const decoder = new TextDecoder('utf-8')
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength)

  const eocdOffset = findEocdOffset(zipBytes, view)
  if (eocdOffset === -1) {
    throw new CoreError('ERR_ZIP_INVALID')
  }

  const entryCount = view.getUint16(eocdOffset + 10, true)
  let centralOffset = view.getUint32(eocdOffset + 16, true)
  const entries: ZipEntry[] = []
  let totalUncompressed = 0

  for (let i = 0; i < entryCount; i++) {
    if (centralOffset + 46 > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    if (view.getUint32(centralOffset, true) !== ZIP_CENTRAL_DIR_SIGNATURE) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const method = view.getUint16(centralOffset + 10, true)
    const expectedCrc32 = view.getUint32(centralOffset + 16, true)
    const compressedSize = view.getUint32(centralOffset + 20, true)
    const uncompressedSize = view.getUint32(centralOffset + 24, true)
    const nameLen = view.getUint16(centralOffset + 28, true)
    const extraLen = view.getUint16(centralOffset + 30, true)
    const commentLen = view.getUint16(centralOffset + 32, true)
    const localHeaderOffset = view.getUint32(centralOffset + 42, true)

    if (centralOffset + 46 + nameLen + extraLen + commentLen > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const name = decoder.decode(zipBytes.subarray(centralOffset + 46, centralOffset + 46 + nameLen))
    centralOffset += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (method !== ZIP_STORE_METHOD) {
      throw new CoreError('ERR_ZIP_UNSUPPORTED_METHOD', { method, name })
    }

    if (uncompressedSize > maxEntryBytes || totalUncompressed + uncompressedSize > maxTotalBytes) {
      throw new CoreError('ERR_ZIP_INVALID')
    }

    if (localHeaderOffset + 30 > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    if (view.getUint32(localHeaderOffset, true) !== ZIP_LOCAL_FILE_SIGNATURE) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compressedSize > zipBytes.length) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    const data = zipBytes.slice(dataStart, dataStart + compressedSize)

    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc32) {
      throw new CoreError('ERR_ZIP_INVALID')
    }
    totalUncompressed += data.length
    if (totalUncompressed > maxTotalBytes) {
      throw new CoreError('ERR_ZIP_INVALID')
    }

    entries.push({ name, data })
  }

  return entries
}
