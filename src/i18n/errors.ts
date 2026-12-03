import { isCoreError } from '@fmologs/qso-core'
import { t, translateIfExists } from './index'

export function translateError(err: unknown): string {
  if (isCoreError(err)) {
    const translated = translateIfExists(
      `errors.${err.code}`,
      err.params as Record<string, string | number> | undefined
    )
    if (translated !== undefined) return translated
  }
  if (err instanceof Error && err.message) {
    const translated = translateIfExists(`errors.${err.message}`)
    if (translated !== undefined) return translated
    return err.message
  }
  return t('errors.ERR_UNKNOWN')
}
