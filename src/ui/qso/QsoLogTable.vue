<template>
  <div class="qso-table-wrap fmo-card">
    <div v-if="loading && items.length === 0" class="table-state">
      {{ t('common.status.loading') }}
    </div>
    <div v-else-if="items.length === 0" class="table-state">
      {{ t('common.status.empty') }}
    </div>
    <div v-else class="table-scroll">
      <table class="qso-table">
        <thead>
          <tr>
            <th class="col-idx">#</th>
            <th>{{ t('logs.columns.utcTime') }}</th>
            <th>{{ t('logs.columns.toCallsign') }}</th>
            <th>{{ t('logs.columns.fromCallsign') }}</th>
            <th>{{ t('logs.columns.freq') }}</th>
            <th>{{ t('logs.columns.mode') }}</th>
            <th>{{ t('logs.columns.grid') }}</th>
            <th>{{ t('logs.columns.relay') }}</th>
            <th>{{ t('logs.columns.comment') }}</th>
            <th v-if="allowDelete" class="col-actions"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="item in items"
            :key="item.id"
            :class="{ 'row-today': item.utcDate === todayUtc }"
          >
            <td class="col-idx">
              <span class="daily-idx-pill" :class="{ today: item.utcDate === todayUtc }">
                {{ item.dailyIndex }}
              </span>
            </td>
            <td class="col-mono">{{ formatUtcDateTime(item.timestamp) }}</td>
            <td>
              <CallsignBadge
                :callsign="item.toCallsign"
                :highlight="item.utcDate === todayUtc"
                @select="emit('select-callsign', $event)"
              />
            </td>
            <td class="col-mono">{{ item.fromCallsign }}</td>
            <td class="col-mono">{{ formatFreqMhz(item.freqHz) }}</td>
            <td>{{ item.mode || '-' }}</td>
            <td class="col-mono">{{ item.toGrid || '-' }}</td>
            <td>{{ item.relayName || '-' }}</td>
            <td class="col-comment">{{ item.comment || '-' }}</td>
            <td v-if="allowDelete" class="col-actions">
              <button
                type="button"
                class="fmo-btn fmo-btn-sm fmo-btn-danger"
                @click="emit('delete', item)"
              >
                {{ t('common.actions.delete') }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatUtcDate, type QsoRecordWithDailyIndex } from '@fmologs/qso-core'
import { t } from '@/i18n'
import { formatFreqMhz, formatUtcDateTime } from '@/i18n/format'
import CallsignBadge from './CallsignBadge.vue'

withDefaults(
  defineProps<{
    items: QsoRecordWithDailyIndex[]
    loading?: boolean
    allowDelete?: boolean
  }>(),
  {
    loading: false,
    allowDelete: false
  }
)

const emit = defineEmits<{
  (e: 'select-callsign', callsign: string): void
  (e: 'delete', record: QsoRecordWithDailyIndex): void
}>()

const todayUtc = computed(() => formatUtcDate(Math.floor(Date.now() / 1000)))
</script>

<style scoped>
.qso-table-wrap {
  overflow: hidden;
}

.table-state {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 0.9rem;
}

.table-scroll {
  width: 100%;
  overflow-x: auto;
}

.qso-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.qso-table th {
  text-align: left;
  padding: 10px 10px;
  background: var(--component-logs-table-header-bg);
  color: var(--component-logs-table-header-text);
  border-bottom: 1px solid var(--component-logs-table-header-border);
  white-space: nowrap;
  font-weight: 600;
}

.qso-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-secondary);
  vertical-align: middle;
  white-space: nowrap;
}

.qso-table tbody tr:hover {
  background: var(--bg-table-hover);
}

.row-today {
  background: var(--bg-today-row);
}

.col-idx {
  width: 48px;
  text-align: center;
}

.col-mono {
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.col-comment {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.daily-idx-pill {
  display: inline-block;
  min-width: 24px;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  text-align: center;
  background: var(--component-logs-index-bg);
  color: var(--text-secondary);
}

.daily-idx-pill.today {
  background: var(--component-logs-index-today-bg);
  color: var(--color-today-accent);
}
</style>
