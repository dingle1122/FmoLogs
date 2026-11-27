<template>
  <div class="result-section">
    <div v-if="loading && items.length === 0" class="empty-state standalone">
      <p class="empty-title">{{ t('common.status.loading') }}</p>
    </div>

    <div v-else-if="items.length === 0" class="empty-state standalone">
      <svg
        class="empty-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
        <polyline points="13 2 13 9 20 9" />
        <line x1="9" y1="13" x2="15" y2="13" />
        <line x1="9" y1="17" x2="13" y2="17" />
      </svg>
      <p class="empty-title">{{ t('common.status.empty') }}</p>
    </div>

    <div v-else class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th class="col-dailyIndex">#</th>
            <th class="col-timestamp">{{ t('logs.columns.utcTime') }}</th>
            <th class="col-toCallsign">{{ t('logs.columns.toCallsign') }}</th>
            <th class="col-freqHz">{{ t('logs.columns.freq') }}</th>
            <th class="col-mode">{{ t('logs.columns.mode') }}</th>
            <th class="col-relayName">{{ t('logs.columns.relay') }}</th>
            <th class="col-toComment">{{ t('logs.columns.comment') }}</th>
            <th v-if="allowDelete" class="col-actions"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in items"
            :key="row.id"
            :class="{ 'row-today': row.utcDate === todayUtc }"
            @click="emit('select-callsign', row.toCallsign)"
          >
            <td
              class="col-dailyIndex"
              :class="{
                'rank-bg-1': row.dailyIndex === 1,
                'rank-bg-2': row.dailyIndex === 2,
                'rank-bg-3': row.dailyIndex === 3,
                'today-index': row.utcDate === todayUtc && row.dailyIndex > 3
              }"
            >
              <span class="daily-index-num">{{ row.dailyIndex }}</span>
            </td>

            <td class="col-timestamp">
              <div class="timestamp-div">
                <div class="date-part">{{ row.utcDate }}</div>
                <div class="time-row">
                  <span>{{ formatTimeOnly(row.timestamp) }}</span>
                  <span v-if="row.utcDate === todayUtc" class="today-badge">TODAY</span>
                </div>
              </div>
            </td>

            <td class="col-toCallsign">
              <div class="callsign-with-grid">
                <div class="callsign-main">
                  <span class="callsign-text">{{ row.toCallsign }}</span>
                  <span v-if="contactCountMap.get(row.toCallsign)" class="contact-count">
                    x{{ contactCountMap.get(row.toCallsign) }}
                  </span>
                </div>
                <div v-if="row.toGrid || gridAddrMap[row.toGrid]" class="callsign-grid">
                  <span>{{ row.toGrid }}</span>
                  <span v-if="gridAddrMap[row.toGrid]" class="callsign-address">
                    {{ gridAddrMap[row.toGrid] }}
                  </span>
                </div>
              </div>
            </td>

            <td class="col-freqHz mono-cell">{{ formatFreqMhz(row.freqHz, false) }}</td>
            <td class="col-mode mono-cell">{{ row.mode || '-' }}</td>
            <td class="col-relayName relay-cell">
              <div class="relay-name">{{ row.relayName || '-' }}</div>
              <div v-if="row.relayAdmin" class="relay-admin">{{ row.relayAdmin }}</div>
            </td>
            <td class="col-toComment">{{ row.comment || '-' }}</td>
            <td v-if="allowDelete" class="col-actions" @click.stop>
              <button
                type="button"
                class="del-icon-btn"
                :title="t('common.actions.delete')"
                @click="emit('delete', row)"
              >
                &times;
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { formatUtcDate, type QsoRecordWithDailyIndex } from '@fmologs/qso-core'
import { t } from '@/i18n'
import { formatFreqMhz } from '@/i18n/format'
import { resolveGridAddress } from '@/services/gridService'

const props = withDefaults(
  defineProps<{
    items: QsoRecordWithDailyIndex[]
    loading?: boolean
    allowDelete?: boolean
    contactCounts?: Map<string, number>
  }>(),
  {
    loading: false,
    allowDelete: false,
    contactCounts: () => new Map()
  }
)

const emit = defineEmits<{
  (e: 'select-callsign', callsign: string): void
  (e: 'delete', record: QsoRecordWithDailyIndex): void
}>()

const todayUtc = computed(() => formatUtcDate(Math.floor(Date.now() / 1000)))
const contactCountMap = computed(() => props.contactCounts || new Map<string, number>())
const gridAddrMap = reactive<Record<string, string>>({})

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function formatTimeOnly(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '-'
  const d = new Date(ts * 1000)
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
}

watch(
  () => props.items,
  async (rows) => {
    const grids = Array.from(new Set(rows.map((r) => r.toGrid).filter(Boolean)))
    for (const g of grids) {
      if (g in gridAddrMap) continue
      gridAddrMap[g] = ''
      const addr = await resolveGridAddress(g)
      if (addr) {
        gridAddrMap[g] = [addr.province, addr.city].filter(Boolean).join(' ')
      }
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.result-section {
  flex: 1;
  min-height: 0;
}

.empty-state.standalone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4rem 1rem;
  color: var(--text-tertiary);
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  border-radius: 10px;
}

.empty-icon {
  width: 48px;
  height: 48px;
  opacity: 0.45;
  margin-bottom: 0.75rem;
}

.empty-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
  color: var(--text-secondary);
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border-radius: 8px;
  background: var(--bg-card);
}

.data-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.9rem;
}

.data-table th,
.data-table td {
  border-bottom: 1px solid var(--border-primary);
  border-right: 1px solid var(--border-primary);
  padding: 0.55rem 0.65rem;
  text-align: left;
  vertical-align: middle;
}

.data-table th:first-child,
.data-table td:first-child {
  border-left: 1px solid var(--border-primary);
}

.data-table th {
  background: var(--component-logs-table-header-bg);
  font-weight: 600;
  font-size: 0.85rem;
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: center;
  border-top: 1px solid var(--component-logs-table-header-border);
  color: var(--component-logs-table-header-text);
  white-space: nowrap;
}

.data-table tbody tr {
  cursor: pointer;
  transition: background-color 0.15s;
}

.data-table tbody tr:nth-child(even) {
  background: var(--bg-table-stripe);
}

.data-table tbody tr.row-today {
  background: var(--bg-today-row);
}

@media (hover: hover) {
  .data-table tbody tr:hover {
    background: var(--bg-table-hover);
  }
}

.col-dailyIndex {
  width: 54px;
  text-align: center !important;
  font-weight: 700;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  background: var(--component-logs-index-bg);
}

.rank-bg-1 {
  background: var(--component-logs-index-rank-1-bg) !important;
  color: var(--rank-gold-muted);
}

.rank-bg-2 {
  background: var(--component-logs-index-rank-2-bg) !important;
  color: var(--rank-slate-muted);
}

.rank-bg-3 {
  background: var(--component-logs-index-rank-3-bg) !important;
  color: var(--rank-bronze-muted);
}

.today-index {
  background: var(--component-logs-index-today-bg) !important;
  color: var(--color-today-accent);
}

.col-timestamp {
  width: 118px;
  text-align: center !important;
  line-height: 1.25;
  white-space: nowrap;
}

.timestamp-div {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.82rem;
}

.date-part {
  color: var(--text-secondary);
}

.time-row {
  display: inline-flex;
  align-items: center;
  color: var(--text-primary);
  font-weight: 500;
}

.today-badge {
  margin-left: 4px;
  font-size: 0.62rem;
  font-weight: 700;
  color: var(--brand-warning-deep);
  background: var(--surface-yellow-100);
  border: 1px solid var(--border-yellow-100);
  border-radius: 3px;
  padding: 0 3px;
}

.col-toCallsign {
  min-width: 180px;
}

.callsign-with-grid {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.callsign-main {
  display: flex;
  align-items: baseline;
}

.callsign-text {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.contact-count {
  margin-left: 6px;
  font-size: 0.8rem;
  color: var(--text-tertiary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.callsign-grid {
  font-size: 0.8rem;
  color: var(--text-secondary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.callsign-address {
  margin-left: 6px;
  font-family: inherit;
  color: var(--text-tertiary);
}

.mono-cell {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  text-align: center !important;
  white-space: nowrap;
}

.relay-cell {
  text-align: center !important;
  min-width: 110px;
}

.relay-name {
  font-weight: 500;
}

.relay-admin {
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.col-toComment {
  min-width: 140px;
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-actions {
  width: 40px;
  text-align: center !important;
}

.del-icon-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid var(--close-btn-border);
  background: transparent;
  color: var(--close-btn-color);
  font-size: 14px;
  line-height: 1;
}

.del-icon-btn:hover {
  background: var(--close-btn-hover-bg);
  color: var(--close-btn-hover-color);
}
</style>
