import { getPlatform } from '@/platform'
import type { GridAddress } from '@/platform/types/grid'

export async function resolveGridAddress(grid: string): Promise<GridAddress | null> {
  if (!grid || !grid.trim()) return null
  try {
    return await getPlatform().grid.gridToAddress(grid)
  } catch {
    return null
  }
}

export async function clearGridAddressCache(): Promise<void> {
  await getPlatform().grid.clearCache()
}
