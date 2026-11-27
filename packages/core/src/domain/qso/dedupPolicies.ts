import { CoreError } from './errors'
import type { DedupPolicyId, IDedupPolicy, IngestContext, NormalizedQsoInput } from './types'

function normalizeUid(uid?: string): string {
  return typeof uid === 'string' ? uid.trim() : ''
}

export const dailyPerDevicePolicy: IDedupPolicy = {
  id: 'daily-per-device',
  buildDedupKey(record: NormalizedQsoInput, ctx: IngestContext): string {
    const uid = normalizeUid(ctx.sourceUid)
    if (uid) {
      return `${ctx.sourceType}:uid:${uid}:${record.fromCallsign}:${record.toCallsign}:${record.utcDate}`
    }
    return `noid:day:${record.fromCallsign}:${record.toCallsign}:${record.utcDate}`
  },
  buildMatchKey(record: NormalizedQsoInput): string {
    return `day:${record.fromCallsign}:${record.toCallsign}:${record.utcDate}`
  }
}

export const exactEventPolicy: IDedupPolicy = {
  id: 'exact-event',
  buildDedupKey(record: NormalizedQsoInput, ctx: IngestContext): string {
    const uid = normalizeUid(ctx.sourceUid)
    const suffix = `${record.fromCallsign}:${record.toCallsign}:${record.timestamp}:${record.mode}:${record.relayName}`
    if (uid) {
      return `${ctx.sourceType}:uid:${uid}:${suffix}`
    }
    return `noid:evt:${suffix}`
  },
  buildMatchKey(record: NormalizedQsoInput): string {
    return `evt:${record.fromCallsign}:${record.toCallsign}:${record.timestamp}:${record.mode}:${record.relayName}`
  }
}

export const stableExternalIdPolicy: IDedupPolicy = {
  id: 'stable-external-id',
  buildDedupKey(record: NormalizedQsoInput, ctx: IngestContext): string {
    const uid = normalizeUid(ctx.sourceUid) || 'default'
    const externalId = (record.sourceRecordId || '').trim()
    if (externalId) {
      return `${ctx.sourceType}:ext:${uid}:${externalId}`
    }
    return exactEventPolicy.buildDedupKey(record, ctx)
  },
  buildMatchKey(record: NormalizedQsoInput): string {
    return exactEventPolicy.buildMatchKey(record)
  }
}

export class DedupPolicyRegistry {
  private readonly policies = new Map<string, IDedupPolicy>()

  constructor() {
    this.register(dailyPerDevicePolicy)
    this.register(exactEventPolicy)
    this.register(stableExternalIdPolicy)
  }

  register(policy: IDedupPolicy): void {
    this.policies.set(policy.id, policy)
  }

  get(id: DedupPolicyId): IDedupPolicy {
    const policy = this.policies.get(id)
    if (!policy) {
      throw new CoreError('ERR_UNKNOWN_DEDUP_POLICY', { id })
    }
    return policy
  }

  has(id: DedupPolicyId): boolean {
    return this.policies.has(id)
  }

  list(): IDedupPolicy[] {
    return Array.from(this.policies.values())
  }
}

export const defaultDedupPolicyRegistry = new DedupPolicyRegistry()
