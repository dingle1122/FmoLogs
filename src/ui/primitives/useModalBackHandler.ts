import { watch, getCurrentScope, onScopeDispose, type Ref } from 'vue'

interface ModalEntry {
  check: () => boolean
  close: () => void
  priority: number
}

const modalRegistry: ModalEntry[] = []
let modalHistoryPushed = false
let popstateInstalled = false

function syncBodyScrollLock(): void {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('modal-scroll-locked', countOpenModals() > 0)
}

function ensureModalHistoryState(): void {
  if (typeof history === 'undefined') return
  if (!modalHistoryPushed && countOpenModals() > 0) {
    history.pushState({ modalOpen: true }, '')
    modalHistoryPushed = true
  }
}

function resetModalHistoryState(): void {
  modalHistoryPushed = false
}

function syncModalInteractionState(): void {
  if (countOpenModals() > 0) {
    ensureModalHistoryState()
  } else {
    resetModalHistoryState()
  }
  syncBodyScrollLock()
}

export function registerModal(check: () => boolean, close: () => void, priority = 100): () => void {
  const entry: ModalEntry = { check, close, priority }
  modalRegistry.push(entry)
  modalRegistry.sort((a, b) => a.priority - b.priority)
  return () => {
    const idx = modalRegistry.indexOf(entry)
    if (idx !== -1) modalRegistry.splice(idx, 1)
    syncBodyScrollLock()
  }
}

export function countOpenModals(): number {
  return modalRegistry.filter((e) => e.check()).length
}

export function closeTopModal(): boolean {
  for (const entry of modalRegistry) {
    if (entry.check()) {
      entry.close()
      return true
    }
  }
  return false
}

function handleModalPopState(event: PopStateEvent): void {
  if (countOpenModals() > 0) {
    event.stopImmediatePropagation()
    closeTopModal()
    modalHistoryPushed = false
    syncBodyScrollLock()
    if (countOpenModals() > 0 && typeof history !== 'undefined') {
      history.pushState({ modalOpen: true }, '')
      modalHistoryPushed = true
    }
  }
}

function installPopstateListener(): void {
  if (popstateInstalled || typeof window === 'undefined') return
  window.addEventListener('popstate', handleModalPopState, { capture: true })
  popstateInstalled = true
}

export function useModalBackHandler(modalRefs: Ref<unknown>[] = []) {
  installPopstateListener()

  if (modalRefs.length > 0) {
    const scope = getCurrentScope()
    const stopWatch = watch(modalRefs, syncModalInteractionState, { deep: true, flush: 'sync' })
    if (scope) {
      onScopeDispose(stopWatch)
    }
  }

  return { registerModal }
}
