import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const NAV_CONFIG_KEY = 'fmo_nav_config'

export const PRIMARY_SLOT_COUNT = 3
export const ACTION_SLOT_COUNT = 2

export const NavItemPrefSchema = z.object({
  id: z.string().min(1),
  visible: z.boolean()
})

export const NavConfigV1Schema = z.object({
  version: z.literal(1),
  items: z.array(NavItemPrefSchema)
})

export const NavLayoutConfigSchema = z.object({
  version: z.literal(2),
  primaryIds: z.array(z.string().min(1)),
  actionIds: z.array(z.string().min(1))
})

export type NavItemPref = z.infer<typeof NavItemPrefSchema>
export type NavConfigV1 = z.infer<typeof NavConfigV1Schema>
export type NavLayoutConfig = z.infer<typeof NavLayoutConfigSchema>

export interface NavLayoutState {
  primaryIds: string[]
  actionIds: string[]
}

/**
 * 将持久化的槽位配置与最新静态路由表对齐：
 * - 固定主菜单 3 个空位（第 1 项作为默认主页）+ 右侧图标区 2 个空位；
 * - 过滤掉已下线或重复的菜单 ID；
 * - 空缺槽位按默认顺序自动补齐。
 */
export function reconcileNavLayout(
  saved: Partial<NavLayoutState> | null | undefined,
  availableIds: string[],
  defaultPrimaryIds: string[],
  defaultActionIds: string[]
): NavLayoutState {
  const validSet = new Set(availableIds)
  const used = new Set<string>()

  const pickSlots = (
    preferred: string[] | undefined,
    fallbacks: string[],
    limit: number
  ): string[] => {
    const result: string[] = []
    const addIfValid = (id: string) => {
      if (result.length >= limit) return
      if (!validSet.has(id) || used.has(id)) return
      used.add(id)
      result.push(id)
    }

    if (Array.isArray(preferred)) {
      for (const id of preferred) {
        if (typeof id === 'string') addIfValid(id)
      }
    }
    for (const id of fallbacks) {
      addIfValid(id)
    }
    for (const id of availableIds) {
      addIfValid(id)
    }
    return result
  }

  const primaryIds = pickSlots(saved?.primaryIds, defaultPrimaryIds, PRIMARY_SLOT_COUNT)
  const actionIds = pickSlots(saved?.actionIds, defaultActionIds, ACTION_SLOT_COUNT)

  return { primaryIds, actionIds }
}

export class NavigationRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async loadLayout(
    availableIds: string[],
    defaultPrimaryIds: string[],
    defaultActionIds: string[]
  ): Promise<NavLayoutState> {
    const raw = await this.storage.getItem(NAV_CONFIG_KEY)
    if (!raw) {
      return reconcileNavLayout(null, availableIds, defaultPrimaryIds, defaultActionIds)
    }
    try {
      const json: unknown = JSON.parse(raw)
      const parsedV2 = NavLayoutConfigSchema.safeParse(json)
      if (parsedV2.success) {
        return reconcileNavLayout(
          {
            primaryIds: parsedV2.data.primaryIds,
            actionIds: parsedV2.data.actionIds
          },
          availableIds,
          defaultPrimaryIds,
          defaultActionIds
        )
      }

      const parsedV1 = NavConfigV1Schema.safeParse(json)
      if (parsedV1.success) {
        const visibleIds = parsedV1.data.items.filter((i) => i.visible).map((i) => i.id)
        return reconcileNavLayout(
          {
            primaryIds: visibleIds.slice(0, PRIMARY_SLOT_COUNT),
            actionIds: defaultActionIds
          },
          availableIds,
          defaultPrimaryIds,
          defaultActionIds
        )
      }
    } catch {
      /* ignore invalid JSON */
    }
    return reconcileNavLayout(null, availableIds, defaultPrimaryIds, defaultActionIds)
  }

  async saveLayout(layout: NavLayoutState): Promise<NavLayoutState> {
    const payload: NavLayoutConfig = {
      version: 2,
      primaryIds: layout.primaryIds.slice(0, PRIMARY_SLOT_COUNT),
      actionIds: layout.actionIds.slice(0, ACTION_SLOT_COUNT)
    }
    NavLayoutConfigSchema.parse(payload)
    await this.storage.setItem(NAV_CONFIG_KEY, JSON.stringify(payload))
    return {
      primaryIds: payload.primaryIds,
      actionIds: payload.actionIds
    }
  }

  async resetLayout(
    availableIds: string[],
    defaultPrimaryIds: string[],
    defaultActionIds: string[]
  ): Promise<NavLayoutState> {
    await this.storage.removeItem(NAV_CONFIG_KEY)
    return reconcileNavLayout(null, availableIds, defaultPrimaryIds, defaultActionIds)
  }
}
