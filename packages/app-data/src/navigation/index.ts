import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const NAV_CONFIG_KEY = 'fmo_nav_config'

export const NavItemPrefSchema = z.object({
  id: z.string().min(1),
  visible: z.boolean()
})

export const NavConfigSchema = z.object({
  version: z.literal(1),
  items: z.array(NavItemPrefSchema)
})

export type NavItemPref = z.infer<typeof NavItemPrefSchema>
export type NavConfig = z.infer<typeof NavConfigSchema>

/**
 * 将持久化菜单配置与最新静态注册表对齐：
 * - 保留用户已保存的顺序与显隐状态；
 * - 过滤掉已下线的旧菜单 ID；
 * - 自动将版本升级新增的菜单项补齐到末尾（默认可见状态由 defaultVisibleIds 决定，未传时默认全部可见）。
 */
export function reconcileNavConfig(
  saved: NavItemPref[] | null | undefined,
  defaultIds: string[],
  pinnedVisibleIds: string[] = [],
  defaultVisibleIds?: string[]
): NavItemPref[] {
  const validSet = new Set(defaultIds)
  const pinnedSet = new Set(pinnedVisibleIds)
  const defaultVisibleSet = defaultVisibleIds ? new Set(defaultVisibleIds) : null
  const seen = new Set<string>()
  const result: NavItemPref[] = []

  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (!item || typeof item.id !== 'string') continue
      if (!validSet.has(item.id) || seen.has(item.id)) continue
      seen.add(item.id)
      result.push({
        id: item.id,
        visible: pinnedSet.has(item.id) ? true : Boolean(item.visible)
      })
    }
  }

  for (const id of defaultIds) {
    if (!seen.has(id)) {
      seen.add(id)
      result.push({
        id,
        visible: pinnedSet.has(id) ? true : defaultVisibleSet ? defaultVisibleSet.has(id) : true
      })
    }
  }

  return result
}

export class NavigationRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async load(
    defaultIds: string[],
    pinnedVisibleIds: string[] = [],
    defaultVisibleIds?: string[]
  ): Promise<NavItemPref[]> {
    const raw = await this.storage.getItem(NAV_CONFIG_KEY)
    if (!raw) {
      return reconcileNavConfig(null, defaultIds, pinnedVisibleIds, defaultVisibleIds)
    }
    try {
      const parsed = NavConfigSchema.safeParse(JSON.parse(raw))
      if (parsed.success) {
        return reconcileNavConfig(
          parsed.data.items,
          defaultIds,
          pinnedVisibleIds,
          defaultVisibleIds
        )
      }
    } catch {
      /* ignore invalid JSON */
    }
    return reconcileNavConfig(null, defaultIds, pinnedVisibleIds, defaultVisibleIds)
  }

  async save(items: NavItemPref[]): Promise<NavItemPref[]> {
    const payload: NavConfig = {
      version: 1,
      items: items.map((item) => ({ id: item.id, visible: Boolean(item.visible) }))
    }
    NavConfigSchema.parse(payload)
    await this.storage.setItem(NAV_CONFIG_KEY, JSON.stringify(payload))
    return payload.items
  }

  async reset(
    defaultIds: string[],
    pinnedVisibleIds: string[] = [],
    defaultVisibleIds?: string[]
  ): Promise<NavItemPref[]> {
    await this.storage.removeItem(NAV_CONFIG_KEY)
    return reconcileNavConfig(null, defaultIds, pinnedVisibleIds, defaultVisibleIds)
  }
}
