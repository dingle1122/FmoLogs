#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const testsDir = path.resolve(process.cwd(), 'tests')
if (!fs.existsSync(testsDir)) {
  process.exit(0)
}

const files = fs
  .readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.mjs'))
  .sort()

for (const file of files) {
  const fullPath = path.join(testsDir, file)
  const result = spawnSync(process.execPath, [fullPath], { stdio: 'inherit' })
  if (result.status !== 0) {
    const details = [
      result.status != null ? `status=${result.status}` : null,
      result.signal ? `signal=${result.signal}` : null,
      result.error ? `error=${result.error.message || result.error}` : null
    ]
      .filter(Boolean)
      .join(', ')
    console.error(`[run-legacy-tests] 测试失败: ${file}${details ? ` (${details})` : ''}`)
    process.exit(result.status ?? 1)
  }
}

console.log(`[run-legacy-tests] 全部 ${files.length} 个存量 Node 测试通过。`)
