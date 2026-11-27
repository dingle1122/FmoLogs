import { getActiveLocale, type SupportedLocale } from '@/i18n'
import { getPlatform } from '@/platform'
import type { GridAddress } from '@/platform/types/grid'

/**
 * 网格逆地理编码（宿主层能力）：
 * - 在 zh-CN 下返回中文省市归属地；
 * - 在非中文语言下返回 null，由展示层优先展示 Maidenhead 网格坐标，避免英文界面混入中文地名。
 */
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

export async function clearGridAddressCache(): Promise<void> {
  await getPlatform().grid.clearCache()
}
