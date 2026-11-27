import { z } from 'zod'

export const MAX_UNIX_TIMESTAMP_32 = 2_147_483_647
export const DEFAULT_FUTURE_TOLERANCE_SECONDS = 120

export const StandardQsoRecordSchema = z.object({
  id: z.string().min(1),
  dedupKey: z.string().min(1),
  matchKey: z.string().min(1),
  dedupPolicy: z.string().min(1),

  timestamp: z.number().int().min(1).max(MAX_UNIX_TIMESTAMP_32),
  utcDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fromCallsign: z.string().min(1),
  toCallsign: z.string().min(1),
  fromGrid: z.string(),
  toGrid: z.string(),
  freqHz: z.number().int().min(1).nullable(),
  mode: z.string(),
  relayName: z.string(),
  relayAdmin: z.string(),
  comment: z.string(),

  sourceType: z.string().min(1),
  sourceTypes: z.array(z.string().min(1)).min(1),
  sourceUid: z.string().min(1).optional(),
  sourceRecordId: z.string().optional(),
  sourceAddressIds: z.array(z.string().min(1)),
  rawExt: z.record(z.unknown()).optional(),

  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0)
})

export const SourceConfigSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string().min(1),
  enabled: z.boolean(),
  uid: z.string().min(1).optional(),
  config: z.record(z.unknown()),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0)
})
