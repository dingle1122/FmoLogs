import { describe, expect, it } from 'vitest'
import { buildAPRSPacket, parseCallsignSsid } from './aprs/core/aprsCodec'
import { calculateAPRS, validateAPRS } from './aprs/core/aprsPasscode'
import { readPcmWav, resampleLinear } from './sstv/core/wavReader'
import { parseFmoStationPacket } from './misc/fmoStationPacket'
import {
  buildHttpUrl,
  buildWebSocketUrl,
  isSafeHttpUrl,
  normalizeHost,
  sanitizeFilename
} from '../utils/urlUtils.js'

describe('APRS 编码安全校验', () => {
  it('解析合法呼号与 SSID', () => {
    expect(parseCallsignSsid('bg1aaa-7')).toEqual({ call: 'BG1AAA', ssid: 7 })
    expect(parseCallsignSsid('BG1AAA')).toEqual({ call: 'BG1AAA', ssid: 0 })
  })

  it('拒绝包含 CRLF 或非法字符的呼号与 action', () => {
    expect(() => parseCallsignSsid('BG1AAA\r\nFAKE')).toThrow()
    expect(() => parseCallsignSsid('BG1AAA:evil')).toThrow()
    expect(() => parseCallsignSsid('BG1AAA-99')).toThrow()
    expect(() =>
      buildAPRSPacket({
        mycall: 'BG1AAA',
        mySSID: 7,
        tocall: 'BG2BBB',
        toSSID: 0,
        action: 'REBOOT\r\nINJECT',
        timeSlot: 12345,
        counter: 1,
        secret: '123456789012'
      })
    ).toThrow()
  })

  it('正常构造 CONTROL 报文', () => {
    const packet = buildAPRSPacket({
      mycall: 'BG1AAA',
      mySSID: 7,
      tocall: 'BG2BBB',
      toSSID: 0,
      action: 'REBOOT',
      timeSlot: 12345,
      counter: 1,
      secret: '123456789012'
    })
    expect(packet.startsWith('BG1AAA-7>APFMO0,TCPIP*::BG2BBB   :CONTROL,REBOOT,12345,1,')).toBe(
      true
    )
    expect(packet).not.toMatch(/[\r\n]/)
  })

  it('validateAPRS 严格拒绝尾部非法字符或 CRLF 注入', () => {
    const code = calculateAPRS('BG1AAA')
    expect(validateAPRS('BG1AAA', String(code))).toBe(true)
    expect(validateAPRS('BG1AAA', code)).toBe(true)
    expect(validateAPRS('BG1AAA', `${code}abc`)).toBe(false)
    expect(validateAPRS('BG1AAA', `${code}\r\nuser EVIL pass -1`)).toBe(false)
  })
})

describe('URL 与文件名安全工具', () => {
  it('isSafeHttpUrl 仅放行 http 与 https', () => {
    expect(isSafeHttpUrl('https://example.com/a?b=1')).toBe(true)
    expect(isSafeHttpUrl('http://192.168.1.10/ws')).toBe(true)
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false)
    expect(isSafeHttpUrl('')).toBe(false)
  })

  it('sanitizeFilename 拦截路径穿越与非法字符', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFilename('..\\..\\evil.apk')).toBe('evil.apk')
    expect(sanitizeFilename('..', 'fallback.db')).toBe('fallback.db')
    expect(sanitizeFilename('...hidden.txt')).toBe('hidden.txt')
    expect(sanitizeFilename('qso:2026*?.zip')).toBe('qso_2026__.zip')
  })

  it('normalizeHost / buildWebSocketUrl / buildHttpUrl 边界处理', () => {
    expect(normalizeHost('http//evil.com')).toBe('http//evil.com')
    expect(buildWebSocketUrl('')).toBe('')
    expect(buildHttpUrl('')).toBe('')
    expect(buildWebSocketUrl('192.168.1.10')).toBe('ws://192.168.1.10/ws')
  })
})

describe('WAV 与 CBOR 边界防御', () => {
  it('截断 WAV 抛出明确错误而非未保护越界', () => {
    expect(() => readPcmWav(new ArrayBuffer(4))).toThrow()
    expect(resampleLinear(new Float32Array(0), 8000, 16000).length).toBe(0)
    expect(() => resampleLinear(new Float32Array([0.1, 0.2]), 0, 16000)).toThrow()
  })

  it('截断 CBOR 证书返回 null 而不越界', () => {
    // base64url(0x59, 0x01) = "WQE"（byte string + 2 字节长度，但只有 1 字节）
    const packet = 'BG1AAA-7>APFMO4:=3954.00N/11623.00E-FMO-V4,STATION,TEST,CERT:WQE'
    expect(parseFmoStationPacket(packet)).toBeNull()
  })
})
