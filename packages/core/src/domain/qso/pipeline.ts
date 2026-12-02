import { defaultDedupPolicyRegistry, type DedupPolicyRegistry } from './dedupPolicies'
import { formatUtcDate, normalizeRawQso } from './normalizer'
import { StandardQsoRecordSchema } from './schema'
import type {
  DedupPolicyId,
  IngestBatchResult,
  IngestContext,
  NormalizedQsoInput,
  QuarantineRecord,
  RawQsoInput,
  SourceType,
  StandardQsoRecord
} from './types'

export interface IPipelineStoragePort {
  getByDedupKey(dedupKey: string): Promise<StandardQsoRecord | undefined>
  findByMatchKey(matchKey: string): Promise<StandardQsoRecord[]>
  putRecord(record: StandardQsoRecord): Promise<void>
  addQuarantine(item: Omit<QuarantineRecord, 'id'>): Promise<void>
  runInWriteTransaction?<T>(fn: () => Promise<T>): Promise<T>
}

const AMBIGUOUS_TIME_TOLERANCE_SECONDS = 5
const INGEST_TX_CHUNK_SIZE = 500

let idCounter = 0

/**
 * 跨环境（含 Chrome 51 / Node，无需 crypto.randomUUID）稳定唯一 ID 生成器。
 */
export function generateRecordId(nowMs = Date.now()): string {
  idCounter = (idCounter + 1) % 0xffff
  const timePart = nowMs.toString(36).padStart(9, '0')
  const seqPart = idCounter.toString(36).padStart(4, '0')
  const randPart = Math.floor(Math.random() * 0x100000000)
    .toString(36)
    .padStart(7, '0')
  return `qso_${timePart}_${seqPart}_${randPart}`
}

function uniqueStrings<T extends string>(items: T[]): T[] {
  const seen = new Set<T>()
  const out: T[] = []
  for (const item of items) {
    if (item && !seen.has(item)) {
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

function pickNonEmptyString(incoming: string, existing: string): string {
  return incoming !== '' ? incoming : existing
}

export function mergeQsoRecord(
  existing: StandardQsoRecord,
  incoming: NormalizedQsoInput,
  ctx: IngestContext,
  options?: {
    upgradeDedupKey?: string
    upgradeSourceUid?: string
    upgradeSourceType?: SourceType
    nowMs?: number
  }
): StandardQsoRecord {
  const nowMs = options?.nowMs ?? ctx.nowMs ?? Date.now()
  const mergedTimestamp = Math.max(existing.timestamp, incoming.timestamp)
  const mergedSourceTypes = uniqueStrings<SourceType>([...existing.sourceTypes, ctx.sourceType])
  const mergedAddressIds = uniqueStrings<string>([
    ...existing.sourceAddressIds,
    ...(ctx.sourceAddressId ? [ctx.sourceAddressId] : [])
  ])

  const mergedRawExt =
    existing.rawExt || incoming.rawExt
      ? { ...(existing.rawExt ?? {}), ...(incoming.rawExt ?? {}) }
      : undefined

  return {
    ...existing,
    // id 永不改变
    id: existing.id,
    dedupKey: options?.upgradeDedupKey ?? existing.dedupKey,
    timestamp: mergedTimestamp,
    utcDate: formatUtcDate(mergedTimestamp),
    fromGrid: pickNonEmptyString(incoming.fromGrid, existing.fromGrid),
    toGrid: pickNonEmptyString(incoming.toGrid, existing.toGrid),
    freqHz: incoming.freqHz !== null ? incoming.freqHz : existing.freqHz,
    mode: pickNonEmptyString(incoming.mode, existing.mode),
    relayName: pickNonEmptyString(incoming.relayName, existing.relayName),
    relayAdmin: pickNonEmptyString(incoming.relayAdmin, existing.relayAdmin),
    comment: pickNonEmptyString(incoming.comment, existing.comment),
    sourceType: options?.upgradeSourceType ?? existing.sourceType,
    sourceTypes: mergedSourceTypes,
    sourceUid: options?.upgradeSourceUid ?? existing.sourceUid,
    sourceRecordId: incoming.sourceRecordId ?? existing.sourceRecordId,
    sourceAddressIds: mergedAddressIds,
    rawExt: mergedRawExt,
    createdAt: Math.min(existing.createdAt, nowMs),
    updatedAt: nowMs
  }
}

function createNewRecord(
  normalized: NormalizedQsoInput,
  dedupKey: string,
  matchKey: string,
  dedupPolicy: DedupPolicyId,
  ctx: IngestContext,
  nowMs: number
): StandardQsoRecord {
  const uid = ctx.sourceUid?.trim() || undefined
  return {
    id: generateRecordId(nowMs),
    dedupKey,
    matchKey,
    dedupPolicy,
    timestamp: normalized.timestamp,
    utcDate: normalized.utcDate,
    fromCallsign: normalized.fromCallsign,
    toCallsign: normalized.toCallsign,
    fromGrid: normalized.fromGrid,
    toGrid: normalized.toGrid,
    freqHz: normalized.freqHz,
    mode: normalized.mode,
    relayName: normalized.relayName,
    relayAdmin: normalized.relayAdmin,
    comment: normalized.comment,
    sourceType: ctx.sourceType,
    sourceTypes: [ctx.sourceType],
    sourceUid: uid,
    sourceRecordId: normalized.sourceRecordId,
    sourceAddressIds: ctx.sourceAddressId ? [ctx.sourceAddressId] : [],
    rawExt: normalized.rawExt,
    createdAt: nowMs,
    updatedAt: nowMs
  }
}

function resolveNoUidAmbiguousMatch(
  candidates: StandardQsoRecord[],
  incoming: NormalizedQsoInput
): StandardQsoRecord | null {
  if (candidates.length === 1) {
    return candidates[0] ?? null
  }

  // 优先按时间戳误差 <= 5s 缩小候选
  const byTime = candidates.filter(
    (c) => Math.abs(c.timestamp - incoming.timestamp) <= AMBIGUOUS_TIME_TOLERANCE_SECONDS
  )
  if (byTime.length === 1) {
    return byTime[0] ?? null
  }

  // 再按 relayName 精确匹配缩小候选
  if (incoming.relayName) {
    const pool = byTime.length > 0 ? byTime : candidates
    const byRelay = pool.filter((c) => c.relayName === incoming.relayName)
    if (byRelay.length === 1) {
      return byRelay[0] ?? null
    }
  }

  return null
}

export async function ingestQsoBatch(
  storage: IPipelineStoragePort,
  rawRecords: RawQsoInput[],
  ctx: IngestContext,
  policyRegistry: DedupPolicyRegistry = defaultDedupPolicyRegistry
): Promise<IngestBatchResult> {
  const policyId: DedupPolicyId = ctx.dedupPolicy ?? 'daily-per-device'
  const policy = policyRegistry.get(policyId)
  const nowMs = ctx.nowMs ?? Date.now()
  const nowSeconds = ctx.nowSeconds ?? Math.floor(nowMs / 1000)

  let inserted = 0
  let updated = 0
  let upgraded = 0
  let quarantined = 0
  let ambiguous = 0
  let lastRecord: StandardQsoRecord | undefined
  const affectedCallsigns = new Set<string>()

  const processSlice = async (slice: RawQsoInput[]): Promise<void> => {
    for (const raw of slice) {
      const normalizedResult = normalizeRawQso(raw, {
        nowSeconds,
        futureToleranceSeconds: ctx.futureToleranceSeconds
      })

      if (!normalizedResult.ok || 'reason' in normalizedResult) {
        const failure = normalizedResult as {
          ok: false
          reasonCode: QuarantineRecord['reasonCode']
          reason: string
        }
        await storage.addQuarantine({
          sourceType: ctx.sourceType,
          sourceId: ctx.sourceAddressId,
          reason: failure.reason,
          reasonCode: failure.reasonCode,
          rawPayload: raw,
          createdAt: nowMs
        })
        quarantined++
        continue
      }

      const normalized = normalizedResult.data
      const dedupKey = policy.buildDedupKey(normalized, ctx)
      const matchKey = policy.buildMatchKey(normalized)
      const hasUid = Boolean(ctx.sourceUid && ctx.sourceUid.trim())

      const validateAndPut = (candidate: StandardQsoRecord): Promise<boolean> => {
        const parsed = StandardQsoRecordSchema.safeParse(candidate)
        if (!parsed.success) {
          return storage
            .addQuarantine({
              sourceType: ctx.sourceType,
              sourceId: ctx.sourceAddressId,
              reason: parsed.error.issues
                .map((iss) => `${iss.path.join('.')}: ${iss.message}`)
                .join('; '),
              reasonCode: 'SCHEMA_INVALID',
              rawPayload: raw,
              createdAt: nowMs
            })
            .then(() => {
              quarantined++
              return false
            })
        }
        return storage.putRecord(candidate).then(() => true)
      }

      // 分支 1：命中 &dedupKey → 原地更新合并
      const exactExisting = await storage.getByDedupKey(dedupKey)
      if (exactExisting) {
        const merged = mergeQsoRecord(exactExisting, normalized, ctx, { nowMs })
        if (await validateAndPut(merged)) {
          updated++
          lastRecord = merged
          affectedCallsigns.add(merged.fromCallsign)
        }
        continue
      }

      // 分支 2：未命中 &dedupKey，带 uid 记录入库 → 检查是否存在无 uid 记录可原地升级
      if (hasUid) {
        const matchCandidates = await storage.findByMatchKey(matchKey)
        const noidCandidate = matchCandidates.find((c) => c.dedupKey.startsWith('noid:'))
        if (noidCandidate) {
          const merged = mergeQsoRecord(noidCandidate, normalized, ctx, {
            upgradeDedupKey: dedupKey,
            upgradeSourceUid: ctx.sourceUid!.trim(),
            upgradeSourceType: ctx.sourceType,
            nowMs
          })
          if (await validateAndPut(merged)) {
            upgraded++
            lastRecord = merged
            affectedCallsigns.add(merged.fromCallsign)
          }
          continue
        }

        // 另一台不同 uid 的设备记录或全新记录 → 各自独立保留，生成新 id 插入
        const created = createNewRecord(normalized, dedupKey, matchKey, policyId, ctx, nowMs)
        if (await validateAndPut(created)) {
          inserted++
          lastRecord = created
          affectedCallsigns.add(created.fromCallsign)
        }
        continue
      }

      // 分支 3：未命中 &dedupKey，无 uid 记录入库（如文件/ADIF 导入）
      const matchCandidates = await storage.findByMatchKey(matchKey)
      if (matchCandidates.length === 0) {
        const created = createNewRecord(normalized, dedupKey, matchKey, policyId, ctx, nowMs)
        if (await validateAndPut(created)) {
          inserted++
          lastRecord = created
          affectedCallsigns.add(created.fromCallsign)
        }
        continue
      }

      const resolved = resolveNoUidAmbiguousMatch(matchCandidates, normalized)
      if (resolved) {
        const merged = mergeQsoRecord(resolved, normalized, ctx, { nowMs })
        if (await validateAndPut(merged)) {
          updated++
          lastRecord = merged
          affectedCallsigns.add(merged.fromCallsign)
        }
      } else {
        ambiguous++
      }
    }
  }

  if (typeof storage.runInWriteTransaction === 'function') {
    for (let i = 0; i < rawRecords.length; i += INGEST_TX_CHUNK_SIZE) {
      const slice = rawRecords.slice(i, i + INGEST_TX_CHUNK_SIZE)
      await storage.runInWriteTransaction(() => processSlice(slice))
    }
  } else {
    await processSlice(rawRecords)
  }

  return {
    inserted,
    updated,
    upgraded,
    quarantined,
    ambiguous,
    totalProcessed: rawRecords.length,
    affectedCallsigns: Array.from(affectedCallsigns),
    lastRecord
  }
}
