import { reactive } from 'vue'

export type ToastType = 'info' | 'success' | 'warning' | 'error'

export interface ToastItem {
  id: number
  message: string
  type: ToastType
  duration: number
}

const toasts = reactive<ToastItem[]>([])
let nextId = 1

function removeToast(id: number): void {
  const idx = toasts.findIndex((t) => t.id === id)
  if (idx !== -1) toasts.splice(idx, 1)
}

function showToast(message: string, type: ToastType = 'info', duration = 3000): number {
  const id = nextId++
  toasts.push({ id, message, type, duration })
  if (duration > 0) {
    setTimeout(() => removeToast(id), duration)
  }
  return id
}

export function useToast() {
  return {
    toasts,
    showToast,
    removeToast,
    info: (msg: string, duration = 3000) => showToast(msg, 'info', duration),
    success: (msg: string, duration = 2600) => showToast(msg, 'success', duration),
    warning: (msg: string, duration = 3500) => showToast(msg, 'warning', duration),
    error: (msg: string, duration = 4500) => showToast(msg, 'error', duration)
  }
}
