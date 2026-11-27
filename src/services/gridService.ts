import { getActiveLocale, type SupportedLocale } from '@/i18n'
import { getPlatform } from '@/platform'
import type { GridAddress } from '@/platform/types/grid'

export async function gridToAddress(grid: string): Promise<GridAddress | null> {
  if (!grid || !grid.trim()) return null
  if (getActiveLocale() !== 'zh-CN') return null
  try {
    return await getPlatform().grid.gridToAddress(grid)
  } catch {
    return null
  }
}

export async function resolveGridAddress(
  grid: string,
  locale: SupportedLocale = getActiveLocale()
): Promise<GridAddress | null> {
  if (!grid || !grid.trim()) return null
  if (locale !== 'zh-CN') return null
  try {
    return await getPlatform().grid.gridToAddress(grid)
  } catch {
    return null
  }
}

export async function clearGridCache(): Promise<void> {
  await getPlatform().grid.clearCache()
}

export async function clearGridAddressCache(): Promise<void> {
  await getPlatform().grid.clearCache()
}
