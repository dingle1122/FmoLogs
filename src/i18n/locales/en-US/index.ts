import type { MessageSchema } from '../../types'
import { aprs } from './aprs'
import { common } from './common'
import { dashboard } from './dashboard'
import { errors } from './errors'
import { logs } from './logs'
import { messages } from './messages'
import { misc } from './misc'
import { nav } from './nav'
import { passport } from './passport'
import { realtime } from './realtime'
import { runtime } from './runtime'
import { settings } from './settings'
import { sstv } from './sstv'

export const enUS = {
  common,
  nav,
  logs,
  dashboard,
  realtime,
  runtime,
  settings,
  aprs,
  messages,
  sstv,
  passport,
  misc,
  errors
} as const satisfies MessageSchema
