import type { IBackgroundService } from '../interfaces/IBackgroundService'

/**
 * Web / Tauri 桌面：使用 WakeLock（可用时）维持屏幕唤醒；
 * 浏览器前台/桌面端通常不会被系统杀，这里只管唤醒锁。
 */
export class WebBackgroundService implements IBackgroundService {
  private wakeLockRef: WakeLockSentinel | null = null
  private requestSeq = 0

  async enable(): Promise<void> {
    const seq = ++this.requestSeq
    try {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        'wakeLock' in navigator
      ) {
        if (this.wakeLockRef) {
          const prev = this.wakeLockRef
          this.wakeLockRef = null
          try {
            await prev.release()
          } catch {
            // 忽略
          }
        }
        // @ts-ignore - 某些运行时缺少类型
        const sentinel: WakeLockSentinel = await navigator.wakeLock.request('screen')
        if (seq !== this.requestSeq) {
          try {
            await sentinel.release()
          } catch {
            // 忽略
          }
          return
        }
        if (this.wakeLockRef) {
          const prev = this.wakeLockRef
          this.wakeLockRef = null
          try {
            await prev.release()
          } catch {
            // 忽略
          }
        }
        this.wakeLockRef = sentinel
      }
    } catch (e) {
      console.debug('[BackgroundService] WakeLock 请求失败:', e)
    }
  }

  async disable(): Promise<void> {
    this.requestSeq++
    try {
      if (this.wakeLockRef) {
        const sentinel = this.wakeLockRef
        this.wakeLockRef = null
        await sentinel.release()
      }
    } catch {
      // 忽略
    }
  }
}
