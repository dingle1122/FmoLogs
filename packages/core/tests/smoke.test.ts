import { describe, expect, it } from 'vitest'
import { normalizeGrid, QSO_CORE_VERSION, validateGrid } from '../src/index'

describe('@fmologs/qso-core Phase 0 骨架验证', () => {
  it('导出 2.0.0 版本号', () => {
    expect(QSO_CORE_VERSION).toBe('2.0.0')
  })

  it('校验并归一化 Maidenhead Grid', () => {
    expect(normalizeGrid(' pm00aa ')).toBe('PM00AA')
    expect(validateGrid('pm00aa')).toEqual({ valid: true, grid: 'PM00AA' })
    expect(validateGrid('ZZ99').valid).toBe(false)
  })
})
