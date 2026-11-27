import { describe, expect, it } from 'vitest'
import { APP_DATA_VERSION } from '../src/index'

describe('@fmologs/app-data Phase 0 骨架验证', () => {
  it('导出 2.0.0 版本号', () => {
    expect(APP_DATA_VERSION).toBe('2.0.0')
  })
})
