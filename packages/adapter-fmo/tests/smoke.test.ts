import { describe, expect, it } from 'vitest'
import { ADAPTER_FMO_VERSION } from '../src/index'

describe('@fmologs/adapter-fmo Phase 0 骨架验证', () => {
  it('导出 2.0.0 版本号', () => {
    expect(ADAPTER_FMO_VERSION).toBe('2.0.0')
  })
})
