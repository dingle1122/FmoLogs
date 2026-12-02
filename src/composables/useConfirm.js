import { ref } from 'vue'
import { t } from '@/i18n'

const visible = ref(false)
const title = ref('')
const message = ref('')
const confirmText = ref('')
const cancelText = ref('')
const showCancel = ref(true)
let resolvePromise = null

export function useConfirm() {
  function show(options, customTitle) {
    if (resolvePromise) {
      const prevResolve = resolvePromise
      resolvePromise = null
      prevResolve(false)
    }
    return new Promise((resolve) => {
      if (typeof options === 'string') {
        message.value = options
        title.value = customTitle || t('common.actions.confirm')
        confirmText.value = t('common.actions.confirm')
        cancelText.value = t('common.actions.cancel')
        showCancel.value = true
      } else {
        message.value = options.message || ''
        title.value = options.title || t('common.actions.confirm')
        confirmText.value = options.confirmText || t('common.actions.confirm')
        cancelText.value = options.cancelText || t('common.actions.cancel')
        showCancel.value = options.showCancel !== false
      }

      visible.value = true
      resolvePromise = resolve
    })
  }

  function confirm() {
    visible.value = false
    if (resolvePromise) {
      resolvePromise(true)
      resolvePromise = null
    }
  }

  function cancel() {
    visible.value = false
    if (resolvePromise) {
      resolvePromise(false)
      resolvePromise = null
    }
  }

  return {
    visible,
    title,
    message,
    confirmText,
    cancelText,
    showCancel,
    show,
    confirm,
    cancel
  }
}

// 导出单例供全局使用
const confirmDialog = useConfirm()
export default confirmDialog
