<template>
  <div v-if="sources.length > 0" class="source-selector">
    <select
      v-if="!viewScope.state.multiSelectMode"
      class="fmo-input source-select"
      :value="viewScope.state.primarySourceId || ''"
      @change="onSelectPrimary"
    >
      <option v-for="src in sources" :key="src.id" :value="src.id">
        {{ formatSourceLabel(src) }}
      </option>
    </select>
    <div v-else class="multi-chips">
      <button
        v-for="src in sources"
        :key="src.id"
        type="button"
        class="source-chip"
        :class="{
          active: viewScope.state.selectedSourceIds.includes(src.id),
          primary: viewScope.state.primarySourceId === src.id
        }"
        @click="toggleSelected(src.id)"
      >
        {{ formatSourceLabel(src) }}
      </button>
    </div>
    <button
      v-if="sources.length > 1"
      type="button"
      class="fmo-btn fmo-btn-sm multi-toggle-btn"
      :class="{ 'fmo-btn-primary': viewScope.state.multiSelectMode }"
      @click="viewScope.setMultiSelectMode(!viewScope.state.multiSelectMode)"
    >
      {{ viewScope.state.multiSelectMode ? '1' : 'N' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import type { SourceConfig } from '@fmologs/qso-core'
import { extractSourceCallsign, useSources } from '@/bridge'

const { sources, viewScope } = useSources()

function formatSourceLabel(src: SourceConfig): string {
  const cs = extractSourceCallsign(src)
  return cs ? `${src.name} (${cs})` : src.name
}

function onSelectPrimary(e: Event) {
  const id = (e.target as HTMLSelectElement).value
  if (id) {
    void viewScope.setPrimarySource(id)
  }
}

function toggleSelected(id: string) {
  const current = viewScope.state.selectedSourceIds
  const exists = current.includes(id)
  const next = exists ? current.filter((x) => x !== id) : [...current, id]
  void viewScope.setSelectedSources(next.length > 0 ? next : [id])
}
</script>

<style scoped>
.source-selector {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
}

.source-select {
  width: auto;
  min-width: 140px;
  max-width: 240px;
  padding: 0.3rem 0.6rem;
  font-size: 0.82rem;
}

.multi-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.source-chip {
  margin: 2px 4px 2px 0;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--border-primary);
  background: var(--bg-container);
  color: var(--text-secondary);
  font-size: 0.78rem;
  cursor: pointer;
}

.source-chip.active {
  background: var(--theme-surface-accent-soft);
  border-color: var(--theme-accent-primary);
  color: var(--theme-accent-primary);
}

.source-chip.primary {
  font-weight: 700;
}

.multi-toggle-btn {
  margin-left: 6px;
}
</style>
