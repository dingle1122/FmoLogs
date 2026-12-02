/**
 * ADIF Parser & Formatter - 支持 UTF-8 字节长度的纯 TS ADIF 编解码器（零 DOM 依赖）。
 */

export interface SimpleAdif {
  header?: Record<string, string>
  records?: Record<string, string>[]
}

const FORBIDDEN_TAG_NAMES = new Set(['__proto__', 'constructor', 'prototype'])

function createNullRecord(): Record<string, string> {
  return Object.create(null) as Record<string, string>
}

export class AdifParser {
  private readonly bytes: Uint8Array
  private cursor = 0
  private readonly decoder = new TextDecoder('utf-8')

  constructor(buffer: ArrayBuffer | Uint8Array) {
    this.bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  }

  static parseAdi(data: ArrayBuffer | Uint8Array | string): SimpleAdif {
    let bytes: Uint8Array
    if (typeof data === 'string') {
      bytes = new TextEncoder().encode(data)
    } else if (data instanceof Uint8Array) {
      bytes = data
    } else if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data)
    } else {
      throw new Error('Invalid input type, expected string, ArrayBuffer or Uint8Array')
    }
    return new AdifParser(bytes).parseTopLevel()
  }

  private skipBomAndWhitespace(): void {
    // Skip UTF-8 BOM (0xEF 0xBB 0xBF)
    if (
      this.cursor + 3 <= this.bytes.length &&
      this.bytes[this.cursor] === 0xef &&
      this.bytes[this.cursor + 1] === 0xbb &&
      this.bytes[this.cursor + 2] === 0xbf
    ) {
      this.cursor += 3
    }
    while (this.cursor < this.bytes.length) {
      const b = this.bytes[this.cursor]
      if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) {
        this.cursor++
      } else {
        break
      }
    }
  }

  parseTopLevel(): SimpleAdif {
    const parsed: SimpleAdif = {}
    this.skipBomAndWhitespace()
    if (this.cursor >= this.bytes.length) {
      return parsed
    }

    // 60 === '<'
    if (this.bytes[this.cursor] !== 60) {
      const header = createNullRecord()
      header.text = this.parseHeaderText()
      while (this.cursor < this.bytes.length) {
        const endOfHeader = this.parseTagValue(header)
        if (endOfHeader) break
      }
      parsed.header = header
    } else {
      // 检查开头标签中是否含 <EOH>（某些文件无前置文本但有 header 字段）
      const eohIdx = this.findHeaderEndIfPresent()
      if (eohIdx !== -1) {
        const header = createNullRecord()
        header.text = ''
        while (this.cursor < this.bytes.length) {
          const endOfHeader = this.parseTagValue(header)
          if (endOfHeader) break
        }
        parsed.header = header
      }
    }

    const records: Record<string, string>[] = []
    while (this.cursor < this.bytes.length) {
      const record = this.parseRecord()
      if (Object.keys(record).length > 0) {
        records.push(record)
      }
    }

    if (records.length > 0) {
      parsed.records = records
    }

    return parsed
  }

  private findHeaderEndIfPresent(): number {
    let pos = this.cursor
    while (pos < this.bytes.length) {
      const startTag = this.findByte(60, pos)
      if (startTag === -1) return -1
      const endTag = this.findByte(62, startTag + 1)
      if (endTag === -1) return -1

      const tagContent = this.decoder.decode(this.bytes.subarray(startTag + 1, endTag))
      const tagParts = tagContent.split(':')
      const tagName = (tagParts[0] ?? '').trim().toLowerCase()

      if (tagName === 'eoh') {
        return startTag
      }
      if (tagName === 'eor' || tagContent === 'APP_LoTW_EOF') {
        return -1
      }

      if (tagParts.length >= 2) {
        const widthStr = (tagParts[1] ?? '').trim()
        if (/^\d+$/.test(widthStr)) {
          const width = Number(widthStr)
          const nextPos = endTag + 1 + width
          if (Number.isSafeInteger(nextPos) && nextPos <= this.bytes.length) {
            pos = nextPos
            continue
          }
        }
      }
      pos = endTag + 1
    }
    return -1
  }

  private parseHeaderText(): string {
    const startTag = this.findByte(60, this.cursor)
    if (startTag === -1) {
      const rest = this.bytes.slice(this.cursor)
      this.cursor = this.bytes.length
      return this.decoder.decode(rest).trim()
    }
    const textBytes = this.bytes.slice(this.cursor, startTag)
    this.cursor = startTag
    return this.decoder.decode(textBytes).trim()
  }

  private parseRecord(): Record<string, string> {
    const record = createNullRecord()
    while (this.cursor < this.bytes.length) {
      const endOfRecord = this.parseTagValue(record)
      if (endOfRecord) break
    }
    return record
  }

  private parseTagValue(record: Record<string, string>): boolean {
    const startTag = this.findByte(60, this.cursor)
    if (startTag === -1) {
      this.cursor = this.bytes.length
      return true
    }

    const endTag = this.findByte(62, startTag)
    if (endTag === -1) {
      this.cursor = this.bytes.length
      return true
    }

    const tagBytes = this.bytes.slice(startTag + 1, endTag)
    const tagContent = this.decoder.decode(tagBytes)
    const tagParts = tagContent.split(':')
    const tagName = (tagParts[0] ?? '').trim().toLowerCase()

    if (tagName === 'eor' || tagName === 'eoh') {
      this.cursor = endTag + 1
      return true
    }

    if (tagContent === 'APP_LoTW_EOF') {
      this.cursor = endTag + 1
      return true
    }

    if (tagParts.length < 2) {
      throw new Error(
        `Encountered field tag without enough parts near byte ${startTag}: ${tagContent.substring(0, 80)}`
      )
    }

    const widthStr = (tagParts[1] ?? '').trim()
    if (!/^\d+$/.test(widthStr)) {
      throw new Error(`Invalid field width near byte ${startTag}: ${tagContent}`)
    }
    const width = Number(widthStr)
    if (!Number.isSafeInteger(width) || width < 0) {
      throw new Error(`Invalid field width near byte ${startTag}: ${tagContent}`)
    }

    const valueStart = endTag + 1
    if (valueStart + width > this.bytes.length) {
      throw new Error(
        `Field length exceeds remaining input near byte ${startTag}: width=${width}, remaining=${this.bytes.length - valueStart}`
      )
    }
    const valueBytes = this.bytes.slice(valueStart, valueStart + width)
    const value = this.decoder.decode(valueBytes)

    if (tagName && !FORBIDDEN_TAG_NAMES.has(tagName)) {
      record[tagName] = value
    }
    this.cursor = valueStart + width
    return false
  }

  private findByte(byte: number, start: number): number {
    for (let i = start; i < this.bytes.length; i++) {
      if (this.bytes[i] === byte) return i
    }
    return -1
  }
}

export class AdifFormatter {
  private readonly obj: SimpleAdif

  constructor(obj: SimpleAdif) {
    this.obj = obj
  }

  static formatAdi(obj: SimpleAdif): string {
    return new AdifFormatter(obj).format()
  }

  format(): string {
    let buffer = ''

    if (this.obj.header !== undefined) {
      if (this.obj.header.text) {
        buffer += `${this.obj.header.text}\n`
      }
      const restOfHeader: Record<string, string> = { ...this.obj.header }
      delete restOfHeader.text
      buffer += AdifFormatter.formatHeaderTags(restOfHeader)
      buffer += '<EOH>\n'
    }

    if (!this.obj.records) {
      return AdifFormatter.prepReturn(buffer)
    }

    for (const rec of this.obj.records) {
      buffer += AdifFormatter.formatRecordTags(rec)
      buffer += '<EOR>\n'
    }

    return AdifFormatter.prepReturn(buffer)
  }

  static formatHeaderTags(obj: Record<string, string>): string {
    const encoder = new TextEncoder()
    let buffer = ''
    for (const [key, value] of Object.entries(obj)) {
      const width = encoder.encode(String(value)).byteLength
      buffer += `<${key.toUpperCase()}:${width}>${value}\n`
    }
    return buffer
  }

  static formatRecordTags(obj: Record<string, string>): string {
    const encoder = new TextEncoder()
    let buffer = ''
    for (const [key, value] of Object.entries(obj)) {
      const strVal = String(value)
      const width = encoder.encode(strVal).byteLength
      buffer += `<${key.toUpperCase()}:${width}>${strVal} `
    }
    return `${buffer.trimEnd()} `
  }

  static prepReturn(buffer: string): string {
    const trimmed = buffer.trim()
    if (trimmed.length === 0) return trimmed
    return `${trimmed}\n`
  }
}
