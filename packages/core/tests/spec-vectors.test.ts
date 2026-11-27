import 'fake-indexeddb/auto'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DexieQsoStorage,
  computeDailyIndexMap,
  ingestQsoBatch,
  normalizeRawQso,
  type DedupPolicyId,
  type RawQsoInput
} from '../src/index'

const specVectorsDir = path.resolve(process.cwd(), 'spec/test-vectors')

function loadVector<T>(fileName: string): T {
  const fullPath = path.join(specVectorsDir, fileName)
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as T
}

describe('spec/test-vectors 黄金测试集', () => {
  it('dirty-data-cleaning.json 100% 通过', () => {
    const vector = loadVector<{
      nowSeconds: number
      cases: Array<{
        name: string
        input: RawQsoInput
        expected: {
          valid: boolean
          reasonCode?: string
          normalized?: Record<string, unknown>
        }
      }>
    }>('dirty-data-cleaning.json')

    for (const c of vector.cases) {
      const res = normalizeRawQso(c.input, { nowSeconds: vector.nowSeconds })
      expect(res.ok, c.name).toBe(c.expected.valid)
      if (c.expected.valid && res.ok && c.expected.normalized) {
        expect(res.data, c.name).toMatchObject(c.expected.normalized)
      }
      if (!c.expected.valid && !res.ok && c.expected.reasonCode) {
        expect(res.reasonCode, c.name).toBe(c.expected.reasonCode)
      }
    }
  })

  it('analytics-daily-index.json 100% 通过', () => {
    const vector = loadVector<{
      records: Array<{
        id: string
        fromCallsign: string
        toCallsign: string
        timestamp: number
        utcDate: string
        createdAt: number
      }>
      expectedDailyIndex: Record<string, number>
    }>('analytics-daily-index.json')

    const map = computeDailyIndexMap(vector.records)
    for (const [id, expectedIdx] of Object.entries(vector.expectedDailyIndex)) {
      expect(map.get(id), `dailyIndex for ${id}`).toBe(expectedIdx)
    }
  })

  it('dedup-and-merge.json 100% 通过', async () => {
    const vector = loadVector<{
      nowSeconds: number
      cases: Array<{
        name: string
        policy: DedupPolicyId
        steps: Array<{
          action: 'ingest'
          sourceType: string
          sourceUid?: string
          sourceAddressId?: string
          record: RawQsoInput
        }>
        expected: {
          count: number
          ambiguous: number
          preserveFirstId?: boolean
          records?: Array<Record<string, unknown>>
        }
      }>
    }>('dedup-and-merge.json')

    for (let i = 0; i < vector.cases.length; i++) {
      const c = vector.cases[i]!
      const storage = new DexieQsoStorage(`spec_dedup_${Date.now()}_${i}`)
      try {
        let totalAmbiguous = 0
        let firstId: string | undefined

        for (let stepIdx = 0; stepIdx < c.steps.length; stepIdx++) {
          const step = c.steps[stepIdx]!
          const res = await ingestQsoBatch(storage, [step.record], {
            sourceType: step.sourceType,
            sourceUid: step.sourceUid,
            sourceAddressId: step.sourceAddressId,
            dedupPolicy: c.policy,
            nowSeconds: vector.nowSeconds,
            nowMs: vector.nowSeconds * 1000 + stepIdx * 1000
          })
          totalAmbiguous += res.ambiguous
          if (stepIdx === 0 && res.lastRecord) {
            firstId = res.lastRecord.id
          }
        }

        const all = await storage.queryAllForExport({})
        expect(all.length, c.name).toBe(c.expected.count)
        expect(totalAmbiguous, `${c.name} ambiguous`).toBe(c.expected.ambiguous)

        if (c.expected.preserveFirstId && firstId) {
          expect(all[0]?.id, `${c.name} preserveFirstId`).toBe(firstId)
        }

        if (c.expected.records) {
          for (let rIdx = 0; rIdx < c.expected.records.length; rIdx++) {
            expect(all[rIdx], `${c.name} record[${rIdx}]`).toMatchObject(c.expected.records[rIdx]!)
          }
        }
      } finally {
        await storage.close()
        await storage.db.delete()
      }
    }
  })
})
