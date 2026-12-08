import { describe, expect, it } from 'vitest'
import { ADAPTER_PASSPORT_VERSION } from '../src/index'

describe('@fmologs/adapter-passport 骨架验证', () => {
  it('导出当前版本号', () => {
    expect(ADAPTER_PASSPORT_VERSION).toBe('2.0.1')
  })
})
