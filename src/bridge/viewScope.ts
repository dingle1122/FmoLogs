import { computed, reactive, readonly } from 'vue'
import type { AppDataStore, ViewScopeState } from '@fmologs/app-data'
import type { SourceConfig } from '@fmologs/qso-core'

export interface ViewScopeController {
  readonly state: Readonly<ViewScopeState>
  readonly activeQuerySourceIds: Readonly<{ value: string[] }>
  readonly activeQueryCallsigns: Readonly<{ value: string[] }>
  hydrate(sources: SourceConfig[]): Promise<void>
  setPrimarySource(sourceId: string | null): Promise<void>
  setSelectedSources(sourceIds: string[]): Promise<void>
  setMultiSelectMode(enabled: boolean): Promise<void>
  reconcileWithSources(sources: SourceConfig[]): Promise<void>
}

export function extractSourceCallsign(source: SourceConfig): string {
  const userInfo = source.config?.userInfo as { callsign?: unknown } | null | undefined
  if (userInfo && typeof userInfo.callsign === 'string') {
    return userInfo.callsign.trim().toUpperCase()
  }
  const direct = source.config?.callsign
  if (typeof direct === 'string') {
    return direct.trim().toUpperCase()
  }
  return ''
}

export function createViewScopeController(
  appData: AppDataStore,
  getSources: () => SourceConfig[],
  onPrimaryChanged?: (sourceId: string | null) => void
): ViewScopeController {
  const state = reactive<ViewScopeState>({
    primarySourceId: null,
    selectedSourceIds: [],
    multiSelectMode: false
  })

  const activeQuerySourceIds = computed<string[]>(() => {
    if (state.multiSelectMode) {
      return state.selectedSourceIds.length > 0
        ? [...state.selectedSourceIds]
        : state.primarySourceId
          ? [state.primarySourceId]
          : []
    }
    return state.primarySourceId ? [state.primarySourceId] : []
  })

  const activeQueryCallsigns = computed<string[]>(() => {
    const ids = new Set(activeQuerySourceIds.value)
    if (ids.size === 0) return []
    const callsigns = new Set<string>()
    for (const s of getSources()) {
      if (!ids.has(s.id)) continue
      const call = extractSourceCallsign(s)
      if (call) callsigns.add(call)
    }
    return Array.from(callsigns)
  })

  async function persist() {
    await appData.preferences.setViewScope({
      primarySourceId: state.primarySourceId,
      selectedSourceIds: [...state.selectedSourceIds],
      multiSelectMode: state.multiSelectMode
    })
  }

  async function reconcileWithSources(sources: SourceConfig[]) {
    const enabledSources = sources.filter((s) => s.enabled)
    const validIds = new Set(enabledSources.map((s) => s.id))

    const prevPrimary = state.primarySourceId
    if (!state.primarySourceId || !validIds.has(state.primarySourceId)) {
      state.primarySourceId = enabledSources[0]?.id ?? null
    }

    const filteredSelected = state.selectedSourceIds.filter((id) => validIds.has(id))
    if (filteredSelected.length === 0 && state.primarySourceId) {
      state.selectedSourceIds = [state.primarySourceId]
    } else {
      state.selectedSourceIds = filteredSelected
    }

    await persist()
    if (prevPrimary !== state.primarySourceId) {
      onPrimaryChanged?.(state.primarySourceId)
    }
  }

  async function hydrate(sources: SourceConfig[]) {
    const saved = await appData.preferences.getViewScope()
    state.primarySourceId = saved.primarySourceId
    state.selectedSourceIds = [...saved.selectedSourceIds]
    state.multiSelectMode = saved.multiSelectMode
    await reconcileWithSources(sources)
  }

  async function setPrimarySource(sourceId: string | null) {
    const next = sourceId || null
    const changed = state.primarySourceId !== next
    state.primarySourceId = next
    if (!state.multiSelectMode) {
      state.selectedSourceIds = next ? [next] : []
    } else if (next && !state.selectedSourceIds.includes(next)) {
      state.selectedSourceIds = [...state.selectedSourceIds, next]
    }
    await persist()
    if (changed) {
      onPrimaryChanged?.(next)
    }
  }

  async function setSelectedSources(sourceIds: string[]) {
    const unique = Array.from(new Set(sourceIds.filter(Boolean)))
    state.selectedSourceIds = unique
    if (unique.length > 0 && (!state.primarySourceId || !unique.includes(state.primarySourceId))) {
      state.primarySourceId = unique[0] ?? null
      onPrimaryChanged?.(state.primarySourceId)
    }
    await persist()
  }

  async function setMultiSelectMode(enabled: boolean) {
    state.multiSelectMode = enabled
    if (!enabled && state.primarySourceId) {
      state.selectedSourceIds = [state.primarySourceId]
    }
    await persist()
  }

  return {
    state: readonly(state) as Readonly<ViewScopeState>,
    activeQuerySourceIds,
    activeQueryCallsigns,
    hydrate,
    setPrimarySource,
    setSelectedSources,
    setMultiSelectMode,
    reconcileWithSources
  }
}
