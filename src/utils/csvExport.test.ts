import { describe, expect, it } from 'vitest'
import { buildCsvContent, escapeCsvCell } from './csvExport'
import {
  formatPassportStampDate,
  getPassportStampImageUrl,
  getPassportStampSvgTextLayout,
  isTrustedPassportStampImageUrl
} from './passportStampIcons'

describe('csvExport', () => {
  it('转义 CSV 公式前缀、引号、逗号与换行符', () => {
    expect(escapeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(escapeCsvCell('+cmd')).toBe("'+cmd")
    expect(escapeCsvCell('-1+2')).toBe("'-1+2")
    expect(escapeCsvCell('@evil')).toBe("'@evil")
    expect(escapeCsvCell('\tleading')).toBe("'\tleading")
    expect(escapeCsvCell('\rleading')).toBe('"\'\rleading"')
    expect(escapeCsvCell('a,b')).toBe('"a,b"')
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""')
    expect(escapeCsvCell('line1\r\nline2')).toBe('"line1\r\nline2"')
    expect(escapeCsvCell('BG5HSJ')).toBe('BG5HSJ')
    expect(escapeCsvCell(42)).toBe('42')
  })

  it('构建完整 CSV 内容并应用单元格转义', () => {
    const csv = buildCsvContent(
      ['#', '呼号', '备注'],
      [
        [1, 'BG5HSJ', '73, good QSO'],
        [2, '=HYPERLINK("http://evil")', 'normal']
      ]
    )
    expect(csv).toBe(
      '#,呼号,备注\n1,BG5HSJ,"73, good QSO"\n2,"\'=HYPERLINK(""http://evil"")",normal'
    )
  })
})

describe('passportStampIcons URL 校验', () => {
  it('仅信任 https://fmo.simy.live 的印章图片覆盖地址，其余回退默认云端 PNG', () => {
    expect(isTrustedPassportStampImageUrl('https://fmo.simy.live/stamp/img/P001.png?v=123')).toBe(
      true
    )
    expect(isTrustedPassportStampImageUrl('http://fmo.simy.live/stamp/img/P001.png')).toBe(false)
    expect(isTrustedPassportStampImageUrl('https://evil.example.com/P001.png')).toBe(false)
    expect(isTrustedPassportStampImageUrl('javascript:alert(1)')).toBe(false)

    expect(getPassportStampImageUrl('p001', 'https://fmo.simy.live/stamp/img/P001.png?v=9')).toBe(
      'https://fmo.simy.live/stamp/img/P001.png?v=9'
    )
    expect(getPassportStampImageUrl('p001', 'http://192.168.1.1/evil.png')).toBe(
      'https://fmo.simy.live/stamp/img/P001.png'
    )
    expect(getPassportStampImageUrl('p001', 'https://evil.example.com/a.png')).toBe(
      'https://fmo.simy.live/stamp/img/P001.png'
    )
  })
})

describe('passportStampIcons SVG 排版', () => {
  const sampleMs = new Date(2026, 11, 19, 10, 6, 0).getTime()
  const sampleSec = Math.floor(sampleMs / 1000)

  it('formatPassportStampDate 同时支持秒与毫秒并输出 YY-MM-DD', () => {
    expect(formatPassportStampDate(sampleMs)).toBe('26-12-19')
    expect(formatPassportStampDate(sampleSec)).toBe('26-12-19')
    expect(formatPassportStampDate(0)).toBe('')
    expect(formatPassportStampDate(Number.NaN)).toBe('')
    expect(formatPassportStampDate(null)).toBe('')
  })

  it('标准章型 G002 输出上次数/中呼号/下日期坐标，无日期时呼号居中', () => {
    const withDate = getPassportStampSvgTextLayout({
      callsign: ' p-bh7ncw-7 ',
      count: 1,
      timestamp: sampleSec,
      stampId: 'G002'
    })
    expect(withDate.count).toBe('1')
    expect(withDate.countAttrs).toMatchObject({ y: '26.5' })
    expect(withDate.call).toBe('BH7NCW')
    expect(withDate.callAttrs).toMatchObject({ y: '52.5' })
    expect(withDate.callAttrs.textLength).toBeUndefined()
    expect(withDate.date).toBe('26-12-19')
    expect(withDate.dateAttrs).toMatchObject({
      y: '69',
      textLength: '42',
      lengthAdjust: 'spacingAndGlyphs'
    })

    const noDate = getPassportStampSvgTextLayout({
      callsign: 'BH7NCW',
      count: 0,
      timestamp: 0,
      stampId: 'G002'
    })
    expect(noDate.count).toBe('')
    expect(noDate.date).toBe('')
    expect(noDate.callAttrs).toMatchObject({ y: '57.5' })
  })

  it('心形 G010 与菱形 G011 应用专用坐标与宽度收敛', () => {
    const heart = getPassportStampSvgTextLayout({
      callsign: 'BH7NCW',
      count: 2,
      timestamp: sampleMs,
      stampId: 'G010'
    })
    expect(heart.countAttrs).toMatchObject({ y: '27.5' })
    expect(heart.callAttrs).toMatchObject({
      y: '44',
      textLength: '50',
      lengthAdjust: 'spacingAndGlyphs'
    })
    expect(heart.dateAttrs).toMatchObject({
      y: '60.5',
      textLength: '34',
      lengthAdjust: 'spacingAndGlyphs'
    })

    const diamond = getPassportStampSvgTextLayout({
      callsign: 'BH7NCW',
      count: 1234,
      timestamp: sampleMs,
      stampId: 'G011'
    })
    expect(diamond.countAttrs).toMatchObject({
      y: '26.5',
      textLength: '22',
      lengthAdjust: 'spacingAndGlyphs'
    })
    expect(diamond.callAttrs).toMatchObject({
      y: '52.5',
      textLength: '48',
      lengthAdjust: 'spacingAndGlyphs'
    })
    expect(diamond.dateAttrs).toMatchObject({
      y: '69',
      textLength: '32',
      lengthAdjust: 'spacingAndGlyphs'
    })
  })
})
