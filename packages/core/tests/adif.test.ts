import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  DexieQsoStorage,
  adifExporter,
  adifImporter,
  getBandFromFreqHz,
  ingestQsoBatch
} from '../src/index'

describe('内置 ADIF 插件双向导入导出', () => {
  it('支持 UTF-8 中文备注双向导入导出、频率 Hz<->MHz 换算与策略自动选择', async () => {
    const storage = new DexieQsoStorage(`core_adif_${Date.now()}`)
    const nowSeconds = 1760000000
    try {
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            fromGrid: 'PM00AA',
            toGrid: 'OM89BB',
            freqHz: 145450000,
            mode: 'FMO',
            relayName: '杭州中继',
            relayAdmin: 'BG5ADM',
            comment: '信号清晰 59！'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', nowSeconds }
      )

      const exportedRecords = await storage.queryAllForExport({})
      const adiText = (await adifExporter.export(exportedRecords, {
        appVersion: '2.0.0'
      })) as string

      expect(adiText).toContain('<FREQ:8>145.4500')
      expect(adiText).toContain('<BAND:2>2m')
      expect(adiText).toContain('杭州中继')
      expect(adiText).toContain('信号清晰 59！')
      expect(getBandFromFreqHz(438500000)).toBe('70cm')

      // 重新解析导出的 ADIF + 混合一条普通无 app_fmo_mode 的 ADIF 记录
      const mixedAdi =
        adiText +
        '<CALL:6>BH1ZZZ <STATION_CALLSIGN:6>BG5ABC <QSO_DATE:8>20251009 <TIME_ON:6>010000 <FREQ:7>438.500 <MODE:2>FM <COMMENT:5>hello <EOR>\n'

      const chunks = await adifImporter.parse(mixedAdi)
      const fmoChunk = chunks.find((c) => c.dedupPolicy === 'daily-per-device')
      const generalChunk = chunks.find((c) => c.dedupPolicy === 'exact-event')

      expect(fmoChunk?.records.length).toBe(1)
      expect(fmoChunk?.records[0]?.freqHz).toBe(145450000)
      expect(fmoChunk?.records[0]?.comment).toBe('信号清晰 59！')
      expect(fmoChunk?.records[0]?.relayName).toBe('杭州中继')

      expect(generalChunk?.records.length).toBe(1)
      expect(generalChunk?.records[0]?.freqHz).toBe(438500000)
      expect(generalChunk?.records[0]?.toCallsign).toBe('BH1ZZZ')
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })
})
