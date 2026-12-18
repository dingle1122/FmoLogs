import { describe, expect, it } from 'vitest'
import { buildCsvContent, escapeCsvCell } from './csvExport'
import { getPassportStampImageUrl, isTrustedPassportStampImageUrl } from './passportStampIcons'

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
