import { isCoreError } from '@fmologs/qso-core'
import { t } from './index'

export function translateError(err: unknown): string {
  if (isCoreError(err)) {
    const key = `errors.${err.code}`
    const translated = t(key, err.params as Record<string, string | number> | undefined)
    if (translated !== key) return translated
  }
  if (err instanceof Error && err.message) {
    const key = `errors.${err.message}`
    const translated = t(key)
    if (translated !== key) return translated
    return err.message
  }
  return t('errors.ERR_UNKNOWN')
}
