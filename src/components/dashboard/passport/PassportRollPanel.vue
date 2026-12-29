<template>
  <section class="roll-panel">
    <DashboardSectionHeader
      :title="t('passport.tabs.roll')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    >
      <template #heading-extra>
        <span
          class="roll-status-pill"
          :class="{ running: started, stopped: !started && zero !== null }"
        >
          {{
            started
              ? t('passport.roll.statusRunning')
              : zero !== null
                ? t('passport.roll.statusStopped')
                : t('passport.roll.statusIdle')
          }}
        </span>
      </template>

      <template #actions>
        <button
          type="button"
          class="panel-action-btn"
          :class="{ 'is-primary': !started }"
          @click="emit('toggle')"
        >
          {{ started ? t('passport.roll.stop') : t('passport.roll.start') }}
        </button>
        <button
          type="button"
          class="panel-action-btn"
          :disabled="rows.length === 0"
          @click="emit('export-csv')"
        >
          {{ t('passport.roll.exportCsv') }}
        </button>
        <button
          v-if="rows.length > 0 && !started"
          type="button"
          class="panel-action-btn is-danger"
          @click="emit('clear')"
        >
          {{ t('passport.roll.clear') }}
        </button>
      </template>
    </DashboardSectionHeader>

    <div class="roll-meta-bar">
      <div class="roll-stat">
        <span class="roll-stat-label">{{ t('passport.roll.arrivedCount') }}</span>
        <span class="roll-stat-val accent">{{ rows.length }}</span>
        <span v-if="t('passport.roll.unitPerson')" class="roll-stat-unit">{{
          t('passport.roll.unitPerson')
        }}</span>
      </div>
      <div class="roll-stat">
        <span class="roll-stat-label">{{ t('passport.roll.elapsed') }}</span>
        <span class="roll-stat-val mono">{{ elapsedText }}</span>
      </div>
      <form class="roll-manual-form" @submit.prevent="handleAddManual">
        <input
          v-model="manualCall"
          type="text"
          class="panel-input roll-manual-input"
          :placeholder="t('passport.roll.manualAddPlaceholder')"
        />
        <button type="submit" class="panel-action-btn" :disabled="!manualCall.trim()">
          {{ t('passport.roll.manualAddBtn') }}
        </button>
      </form>
      <span class="inline-tip">{{ t('passport.roll.inlineEditTip') }}</span>
    </div>

    <div class="roll-body">
      <template v-if="rows.length > 0">
        <!-- 桌面端表格 -->
        <div class="table-wrap desktop-only">
          <table class="data-table roll-table">
            <colgroup>
              <col class="col-w-idx" />
              <col class="col-w-call" />
              <col class="col-w-first" />
              <col class="col-w-freq" />
              <col class="col-w-device" />
              <col class="col-w-qth" />
              <col class="col-w-grid" />
              <col class="col-w-ant" />
              <col class="col-w-cnt" />
              <col class="col-w-act" />
            </colgroup>
            <thead>
              <tr>
                <th class="col-num">{{ t('passport.roll.colIndex') }}</th>
                <th>{{ t('passport.roll.colCallsign') }}</th>
                <th>{{ t('passport.roll.colFirst') }}</th>
                <th>{{ t('passport.roll.colFreq') }}</th>
                <th>{{ t('passport.roll.colDevice') }}</th>
                <th>{{ t('passport.roll.colQth') }}</th>
                <th>{{ t('passport.roll.colGrid') }}</th>
                <th>{{ t('passport.roll.colAntenna') }}</th>
                <th class="col-num">{{ t('passport.roll.colCount') }}</th>
                <th class="col-num"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in rows" :key="row.call" :class="{ hot: row.hot }">
                <td class="col-num dim">{{ idx + 1 }}</td>
                <td class="callsign-cell">{{ row.call }}</td>
                <td class="mono dim">{{ formatWallTime(row.first) }}</td>
                <td
                  v-for="field in editableFields"
                  :key="field"
                  class="editable-cell"
                  :class="{
                    mono: field === 'f' || field === 'g',
                    'is-editing':
                      editingCell && editingCell.idx === idx && editingCell.field === field
                  }"
                  :title="row[field] || t('passport.roll.editHint')"
                  @click="startCellEdit(idx, field)"
                >
                  <span
                    class="cell-text"
                    :class="{
                      'cell-ph': !row[field],
                      'is-hidden':
                        editingCell && editingCell.idx === idx && editingCell.field === field
                    }"
                    >{{ row[field] || '--' }}</span
                  >
                  <input
                    v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                    ref="cellInputRef"
                    v-model="editingValue"
                    type="text"
                    class="cell-input cell-input-overlay"
                    :placeholder="fieldPlaceholder(field)"
                    @keydown="handleCellKeydown"
                    @blur="commitCellEdit(true)"
                    @click.stop
                  />
                </td>
                <td class="col-num mono">{{ row.n }}</td>
                <td class="col-num">
                  <button
                    type="button"
                    class="row-del-btn"
                    :title="t('settings.fmo.delete')"
                    @click="emit('remove-row', idx)"
                  >
                    &times;
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="mobile-cards">
          <div v-for="(row, idx) in rows" :key="row.call" class="m-card" :class="{ hot: row.hot }">
            <div class="m-card-head">
              <div class="m-card-title">
                <span class="dim mono">#{{ idx + 1 }}</span>
                <span class="callsign-cell">{{ row.call }}</span>
                <span class="dim mono m-time">{{ formatWallTime(row.first) }}</span>
              </div>
              <div class="m-card-right">
                <span class="dim mono">x{{ row.n }}</span>
                <button
                  type="button"
                  class="row-del-btn"
                  :title="t('settings.fmo.delete')"
                  @click="emit('remove-row', idx)"
                >
                  &times;
                </button>
              </div>
            </div>
            <div class="m-roll-grid">
              <div
                v-for="field in editableFields"
                :key="field"
                class="m-roll-field"
                @click="startCellEdit(idx, field)"
              >
                <span class="m-lbl">{{ fieldLabel(field) }}</span>
                <div class="m-roll-val">
                  <input
                    v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                    ref="cellInputRef"
                    v-model="editingValue"
                    type="text"
                    class="cell-input m-cell-input"
                    :placeholder="fieldPlaceholder(field)"
                    @keydown="handleCellKeydown"
                    @blur="commitCellEdit(true)"
                    @click.stop
                  />
                  <span v-else-if="row[field]" :class="{ mono: field === 'f' || field === 'g' }">{{
                    row[field]
                  }}</span>
                  <span v-else class="cell-ph">--</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <DashboardEmptyState
        v-else
        :title="
          started
            ? t('passport.roll.emptyRunning')
            : zero !== null
              ? t('passport.roll.emptyStopped')
              : t('passport.roll.emptyIdle')
        "
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import DashboardSectionHeader from '../base/DashboardSectionHeader.vue'
import DashboardEmptyState from '../base/DashboardEmptyState.vue'

export type RollEditableField = 'f' | 'r' | 'q' | 'g' | 'a'

export interface PassportRollRow {
  call: string
  first: number
  last: number
  n: number
  f: string
  r: string
  q: string
  g: string
  a: string
  hot?: boolean
}

const props = withDefaults(
  defineProps<{
    rows: PassportRollRow[]
    started: boolean
    zero: number | null
    elapsedText: string
    resetKey?: string
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
  }>(),
  {
    resetKey: '',
    editing: false,
    canMoveUp: false,
    canMoveDown: false
  }
)

const emit = defineEmits<{
  (e: 'toggle'): void
  (e: 'export-csv'): void
  (e: 'clear'): void
  (e: 'add-manual', callsign: string): void
  (e: 'update-cell', idx: number, field: RollEditableField, value: string): void
  (e: 'remove-row', idx: number): void
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
}>()

const editableFields: RollEditableField[] = ['f', 'r', 'q', 'g', 'a']
const manualCall = ref('')
const editingCell = ref<{ idx: number; field: RollEditableField } | null>(null)
const editingValue = ref('')
const cellInputRef = ref<HTMLInputElement[] | HTMLInputElement | null>(null)

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

function formatWallTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '--'
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

function fieldLabel(field: RollEditableField): string {
  if (field === 'f') return t('passport.roll.colFreq')
  if (field === 'r') return t('passport.roll.colDevice')
  if (field === 'q') return t('passport.roll.colQth')
  if (field === 'g') return t('passport.roll.colGrid')
  return t('passport.roll.colAntenna')
}

function fieldPlaceholder(field: RollEditableField): string {
  if (field === 'f') return t('passport.roll.phFreq')
  if (field === 'r') return t('passport.roll.phDevice')
  if (field === 'q') return t('passport.roll.phQth')
  if (field === 'g') return t('passport.roll.phGrid')
  return t('passport.roll.phAntenna')
}

function handleAddManual() {
  const call = manualCall.value.trim().toUpperCase()
  if (!call) return
  emit('add-manual', call)
  manualCall.value = ''
}

function startCellEdit(idx: number, field: RollEditableField) {
  const row = props.rows[idx]
  if (!row) return
  editingCell.value = { idx, field }
  editingValue.value = row[field] || ''
  void nextTick(() => {
    const list = Array.isArray(cellInputRef.value) ? cellInputRef.value : [cellInputRef.value]
    const el = list.find((item) => item && item.offsetParent !== null) || list[0]
    el?.focus()
    el?.select()
  })
}

function commitCellEdit(save: boolean) {
  const cell = editingCell.value
  if (!cell) return
  editingCell.value = null
  if (save) {
    emit('update-cell', cell.idx, cell.field, editingValue.value.trim())
  }
}

function handleCellKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    commitCellEdit(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    commitCellEdit(false)
  } else if (e.key === 'Tab') {
    e.preventDefault()
    const current = editingCell.value
    commitCellEdit(true)
    if (!current || props.rows.length === 0) return
    const fieldIdx = editableFields.indexOf(current.field)
    if (fieldIdx === -1) return
    const dir = e.shiftKey ? -1 : 1
    let nextFieldIdx = fieldIdx + dir
    let nextRowIdx = current.idx
    if (nextFieldIdx >= editableFields.length) {
      nextFieldIdx = 0
      nextRowIdx += 1
    } else if (nextFieldIdx < 0) {
      nextFieldIdx = editableFields.length - 1
      nextRowIdx -= 1
    }
    const nextField = editableFields[nextFieldIdx]
    if (nextRowIdx >= 0 && nextRowIdx < props.rows.length && nextField) {
      startCellEdit(nextRowIdx, nextField)
    }
  }
}

watch(
  () => props.resetKey,
  () => {
    editingCell.value = null
  }
)

watch(
  () => props.rows.length,
  (len) => {
    if (editingCell.value && editingCell.value.idx >= len) {
      editingCell.value = null
    }
  }
)
</script>

<style scoped>
.roll-panel {
  flex-shrink: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}

.panel-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 1.9rem;
  padding: 0.25rem 0.58rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.15s,
    color 0.15s,
    background 0.15s;
}

.panel-action-btn.is-primary {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-white);
}

.panel-action-btn.is-danger {
  color: var(--brand-danger-strong);
}

.panel-action-btn:disabled {
  cursor: default;
  opacity: 0.45;
}

@media (hover: hover) and (pointer: fine) {
  .panel-action-btn:not(:disabled):hover {
    border-color: var(--border-secondary);
    background: var(--bg-table-stripe);
    color: var(--text-primary);
  }

  .panel-action-btn.is-primary:not(:disabled):hover {
    border-color: var(--brand-primary-hover);
    background: var(--brand-primary-hover);
    color: var(--color-white);
  }

  .panel-action-btn.is-danger:not(:disabled):hover {
    border-color: var(--brand-danger);
    background: var(--bg-table-stripe);
    color: var(--brand-danger-hover);
  }
}

.roll-status-pill {
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-tertiary);
  font-size: 0.74rem;
  font-weight: 500;
}

.roll-status-pill.running {
  background: var(--alpha-success-12);
  color: var(--color-speaking);
  font-weight: 600;
}

.roll-status-pill.stopped {
  background: var(--alpha-warning-08);
  color: var(--brand-warning);
}

.roll-meta-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  padding: 0 0.65rem 0.25rem;
}

.roll-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 0.28rem;
}

.roll-stat-label,
.roll-stat-unit {
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.roll-stat-val {
  color: var(--text-primary);
  font-size: 1.05rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.roll-stat-val.accent {
  color: var(--color-speaking);
}

.roll-manual-form {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.panel-input {
  min-height: 1.9rem;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.82rem;
  line-height: 1.25;
  box-sizing: border-box;
}

.panel-input:focus {
  outline: none;
}

.panel-input:focus-visible {
  border-color: var(--color-primary);
}

.roll-manual-input {
  width: 9.2rem;
  text-transform: uppercase;
}

.inline-tip {
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.roll-body {
  padding: 0.55rem 0.65rem;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.data-table th {
  text-align: left;
  padding: 0.55rem 0.72rem;
  background: var(--dashboard-card-bg-subtle);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.78rem;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}

.data-table td {
  padding: 0.52rem 0.72rem;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-primary);
  white-space: nowrap;
}

.data-table tbody tr:last-child td {
  border-bottom: none;
}

@media (hover: hover) and (pointer: fine) {
  .data-table tbody tr:hover {
    background: var(--dashboard-card-bg-hover);
  }
}

.data-table tbody tr.hot,
.m-card.hot {
  background: var(--alpha-success-08);
  transition: background 1.5s ease-out;
}

.data-table th.col-num,
.data-table td.col-num {
  width: 1%;
  text-align: center;
}

.roll-table {
  table-layout: fixed;
  min-width: 820px;
}

.col-w-idx {
  width: 46px;
}

.col-w-call {
  width: 112px;
}

.col-w-first {
  width: 96px;
}

.col-w-freq {
  width: 110px;
}

.col-w-device {
  width: 15%;
}

.col-w-qth {
  width: 20%;
}

.col-w-grid {
  width: 96px;
}

.col-w-ant {
  width: 13%;
}

.col-w-cnt {
  width: 82px;
}

.col-w-act {
  width: 38px;
}

.row-del-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.65;
  transition:
    opacity 0.15s,
    color 0.15s,
    background 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .row-del-btn:hover {
    opacity: 1;
    color: var(--brand-danger-strong);
    background: var(--dashboard-card-bg-hover);
  }
}

.callsign-cell {
  font-weight: 700;
}

.mono {
  font-family: 'IntelOneMono', monospace;
  font-variant-numeric: tabular-nums;
}

.dim {
  color: var(--text-tertiary);
}

.editable-cell {
  position: relative;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (hover: hover) and (pointer: fine) {
  .editable-cell:hover {
    background: var(--dashboard-card-bg-hover);
    box-shadow: inset 0 0 0 1px var(--border-light);
  }
}

.editable-cell.is-editing {
  background: var(--dashboard-card-bg-hover);
}

.cell-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-text.is-hidden {
  visibility: hidden;
}

.cell-ph {
  color: var(--text-tertiary);
  opacity: 0.55;
}

.cell-input {
  width: 100%;
  min-width: 0;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--color-primary);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  outline: none;
  box-sizing: border-box;
}

.cell-input-overlay {
  position: absolute;
  top: 3px;
  right: 6px;
  bottom: 3px;
  left: 6px;
  width: calc(100% - 12px);
  height: calc(100% - 6px);
  padding: 0 0.4rem;
}

.mobile-cards {
  display: none;
  flex-direction: column;
  gap: 0.45rem;
}

.m-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem 0.75rem;
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
}

.m-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.m-card-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.m-card-right {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.m-time {
  font-size: 0.78rem;
}

.m-lbl {
  font-size: 0.74rem;
  color: var(--text-tertiary);
}

.m-roll-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.m-roll-field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.32rem 0.48rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-card-bg-subtle);
  font-size: 0.8rem;
  cursor: pointer;
}

.m-roll-val {
  min-height: 24px;
  display: flex;
  align-items: center;
}

.m-cell-input {
  height: 24px;
  padding: 0 0.35rem;
}

@supports not (display: grid) {
  .m-roll-grid {
    display: flex;
    flex-wrap: wrap;
    margin: -0.2rem;
  }

  .m-roll-grid > .m-roll-field {
    flex: 1 1 calc(50% - 0.5rem);
    min-width: 0;
    margin: 0.2rem;
  }
}

@media (max-width: 760px) {
  .desktop-only {
    display: none;
  }

  .mobile-cards {
    display: flex;
  }
}

@media (max-width: 520px) {
  .roll-meta-bar {
    gap: 0.45rem 0.75rem;
  }

  .roll-manual-form {
    width: 100%;
  }

  .roll-manual-input {
    flex: 1;
    width: auto;
  }

  .m-roll-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
