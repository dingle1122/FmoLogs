import { reactive } from 'vue'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

interface ConfirmState {
  visible: boolean
  title: string
  message: string
  confirmText: string
  cancelText: string
  danger: boolean
  resolver: ((accepted: boolean) => void) | null
}

const state = reactive<ConfirmState>({
  visible: false,
  title: '',
  message: '',
  confirmText: '',
  cancelText: '',
  danger: false,
  resolver: null
})

function openConfirm(options: ConfirmOptions | string): Promise<boolean> {
  const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options
  if (state.resolver) {
    state.resolver(false)
    state.resolver = null
  }
  state.title = opts.title || ''
  state.message = opts.message
  state.confirmText = opts.confirmText || ''
  state.cancelText = opts.cancelText || ''
  state.danger = Boolean(opts.danger)
  state.visible = true

  return new Promise<boolean>((resolve) => {
    state.resolver = resolve
  })
}

function resolveConfirm(accepted: boolean): void {
  state.visible = false
  const fn = state.resolver
  state.resolver = null
  if (fn) fn(accepted)
}

export function useConfirm() {
  return {
    state,
    confirm: openConfirm,
    resolveConfirm
  }
}
