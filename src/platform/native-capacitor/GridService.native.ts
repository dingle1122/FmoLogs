import type { IGridService } from '../interfaces/IGridService'
import type { GridAddress } from '../types/grid'
import { registerPlugin } from '@capacitor/core'
import { WebGridService } from '../web/GridService.web'

/**
 * Android 原生 Grid 插件。
 * 原生侧统一走「内存 LRU → SQLite 持久化 → 远程 API」三级缓存。
 */
interface FmoGridPlugin {
  gridToAddress(opts: { grid: string }): Promise<GridAddress>
  clearCache(): Promise<void>
}

const FmoGrid = registerPlugin<FmoGridPlugin>('FmoGrid')

function isPluginUnimplementedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; message?: unknown }
  if (typeof e.code === 'string' && e.code.toUpperCase() === 'UNIMPLEMENTED') {
    return true
  }
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : String(err).toLowerCase()
  return msg.includes('not implemented') || msg.includes('unimplemented')
}

export class NativeGridService implements IGridService {
  private fallback: WebGridService | null = null
  private nativeUnavailable = false

  private getFallback(): WebGridService {
    if (!this.fallback) {
      this.fallback = new WebGridService()
    }
    return this.fallback
  }

  private markNativeUnavailable(err: unknown) {
    if (!this.nativeUnavailable) {
      console.warn('[Grid] native FmoGrid unavailable, falling back to fetch', err)
    }
    this.nativeUnavailable = true
  }

  async gridToAddress(grid: string): Promise<GridAddress | null> {
    if (this.nativeUnavailable) return this.getFallback().gridToAddress(grid)
    try {
      const result = await FmoGrid.gridToAddress({ grid })
      return result ?? null
    } catch (err) {
      if (isPluginUnimplementedError(err)) {
        this.markNativeUnavailable(err)
        return this.getFallback().gridToAddress(grid)
      }
      throw err
    }
  }

  async clearCache(): Promise<void> {
    if (this.nativeUnavailable) {
      await this.getFallback().clearCache()
      return
    }
    try {
      await FmoGrid.clearCache()
    } catch (err) {
      if (isPluginUnimplementedError(err)) {
        this.markNativeUnavailable(err)
        await this.getFallback().clearCache()
        return
      }
      throw err
    }
  }
}
