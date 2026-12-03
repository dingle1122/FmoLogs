import type { IBackgroundService } from '../interfaces/IBackgroundService'

/**
 * Web / Tauri 桌面：使用 WakeLock（可用时）维持屏幕唤醒；
 * 浏览器前台/桌面端通常不会被系统杀，这里只管唤醒锁。
 */
export class WebBackgroundService implements IBackgroundService {
  private wakeLockRef: WakeLockSentinel | null = null
  private desiredEnabled = false

  async enable(): Promise<void> {
    this.desiredEnabled = true
    try {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        'wakeLock' in navigator
      ) {
        if (this.wakeLockRef) {
          try {
            await this.wakeLockRef.release()
          } catch {
            // 忽略
          }
          this.wakeLockRef = null
        }
        // @ts-ignore - 某些运行时缺少类型
        const sentinel: WakeLockSentinel = await navigator.wakeLock.request('screen')
        if (!this.desiredEnabled) {
          try {
            await sentinel.release()
          } catch {
            // 忽略
          }
          return
        }
        this.wakeLockRef = sentinel
      }
    } catch (e) {
      console.debug('[BackgroundService] WakeLock 请求失败:', e)
    }
  }

  async disable(): Promise<void> {
    this.desiredEnabled = false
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
