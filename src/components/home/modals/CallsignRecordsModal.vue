<template>
  <div v-if="visible" class="modal-overlay" @click.self="$emit('close')">
    <div class="modal modal-callsign-records">
      <div class="modal-header">
        <div class="friend-callsign">
          {{ callsign }}
          <span class="contact-count">&nbsp;x{{ records ? records.total : 0 }}</span>
        </div>
        <button class="close-btn" @click="$emit('close')">&times;</button>
      </div>
      <div ref="modalBodyRef" class="modal-body">
        <div v-if="records && records.data.length > 0" class="record-cards-grid">
          <div
            v-for="(record, index) in records.data"
            :key="record.timestamp + '-' + index"
            ref="cardRefs"
            class="record-card"
            :class="{
              'today-record': isTodayContact(record.timestamp),
              'highlighted-record': highlightTimestamp === record.timestamp
            }"
          >
            <div class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.date') }}</span>
              <span class="record-value">{{ formatTimestamp(record.timestamp) }}</span>
            </div>
            <div class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.remote') }}</span>
              <span class="record-value">{{ record.toCallsign }} / {{ record.toGrid || '-' }}</span>
            </div>
            <div v-if="gridAddressMap[record.toGrid]" class="record-row">
              <span class="record-label"></span>
              <span class="record-value address-line">{{ gridAddressMap[record.toGrid] }}</span>
            </div>
            <div class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.local') }}</span>
              <span class="record-value"
                >{{ record.fromCallsign }} / {{ record.fromGrid || '-' }}</span
              >
            </div>
            <div v-if="gridAddressMap[record.fromGrid]" class="record-row">
              <span class="record-label"></span>
              <span class="record-value address-line">{{ gridAddressMap[record.fromGrid] }}</span>
            </div>
            <div class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.freq') }}</span>
              <span class="record-value">{{ formatFreqHz(record.freqHz) }} MHz</span>
            </div>
            <div v-if="record.relayName?.trim() || record.relayAdmin?.trim()" class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.relay') }}</span>
              <span class="record-value"
                >{{ record.relayName
                }}<template v-if="record.relayAdmin?.trim()"
                  >（{{ record.relayAdmin }}）</template
                ></span
              >
            </div>
            <div v-if="record.toComment" class="record-row">
              <span class="record-label">{{ t('logs.recordsModal.comment') }}</span>
              <span class="record-value">{{ record.toComment }}</span>
            </div>
          </div>
        </div>
        <div v-else class="empty-hint">{{ t('logs.recordsModal.empty') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, reactive, onUnmounted } from 'vue'
import { t } from '@/i18n'
import { formatTimestamp, formatFreqHz, isTodayContact } from '../constants'
import { gridToAddress } from '@/platform/gridService'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  callsign: {
    type: String,
    default: ''
  },
  records: {
    type: Object,
    default: null
  },
  highlightTimestamp: {
    type: Number,
    default: null
  }
})

defineEmits(['close'])

const cardRefs = ref([])
const modalBodyRef = ref(null)

const gridAddressMap = reactive({})

function formatAddress(data) {
  if (!data) return ''
  const province = data.province || ''
  const city = data.city || ''
  const district = data.district || ''

  const parts = []
  if (province) parts.push(province)
  if (city && city !== province) parts.push(city)
  if (district) parts.push(district)

  return parts.join('-')
}

async function loadGridAddresses(records) {
  if (!records?.data?.length) return
  const grids = new Set()
  for (const record of records.data) {
    if (record.toGrid) grids.add(record.toGrid)
    if (record.fromGrid) grids.add(record.fromGrid)
  }
  for (const grid of grids) {
    if (gridAddressMap[grid]) continue
    try {
      const result = await gridToAddress(grid)
      const formatted = formatAddress(result)
      if (formatted) gridAddressMap[grid] = formatted
    } catch {
      // ignore transient error
    }
  }
}

function scrollToHighlight() {
  if (!props.highlightTimestamp || !props.records?.data?.length) return
  const index = props.records.data.findIndex((r) => r.timestamp === props.highlightTimestamp)
  if (index === -1) return
  const el = cardRefs.value[index]
  if (!el || !modalBodyRef.value) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

let scrollHighlightTimer = null

function clearScrollHighlightTimer() {
  if (scrollHighlightTimer) {
    clearTimeout(scrollHighlightTimer)
    scrollHighlightTimer = null
  }
}

onUnmounted(() => {
  clearScrollHighlightTimer()
})

watch(
  () => [props.visible, props.records],
  ([newVisible, newRecords]) => {
    clearScrollHighlightTimer()
    if (newVisible && newRecords) {
      loadGridAddresses(newRecords)
    }
    if (newVisible && props.highlightTimestamp) {
      nextTick(() => {
        clearScrollHighlightTimer()
        scrollHighlightTimer = setTimeout(() => {
          scrollHighlightTimer = null
          scrollToHighlight()
        }, 100)
      })
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--overlay-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1010;
}

.modal {
  background: var(--bg-card);
  border-radius: 8px;
  box-shadow: 0 4px 20px var(--shadow-modal);
}

.modal-callsign-records {
  width: 90%;
  max-width: 900px;
  height: calc(var(--vh, 1vh) * 80);
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1rem;
  border-bottom: 1px solid var(--border-light);
}

.friend-callsign {
  font-size: 1.1rem;
  font-weight: 600;
}

.contact-count {
  font-size: 0.85rem;
  color: var(--component-record-card-count-text);
  font-weight: 400;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem;
}

.modal-footer {
  flex-shrink: 0;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--border-light);
  background: var(--bg-card);
}

.record-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.record-card {
  background: var(--component-record-card-bg);
  border: 1px solid var(--component-record-card-border);
  border-radius: 8px;
  padding: 0.75rem;
}

.record-row {
  display: flex;
  margin-bottom: 0.3rem;
  font-size: 0.85rem;
  line-height: 1.4;
}

.record-row:last-child {
  margin-bottom: 0;
}

.record-label {
  color: var(--component-record-card-label-text);
  flex-shrink: 0;
  min-width: 60px;
  padding-right: 0.25rem;
}

.record-value {
  color: var(--component-record-card-value-text);
  flex: 1;
  min-width: 0;
  word-break: break-all;
}

.address-line {
  color: var(--component-record-card-address-text);
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.record-card.today-record {
  background: var(--component-record-card-today-bg);
  border-color: var(--component-record-card-today-border);
}

.record-card.highlighted-record {
  outline: 2px solid var(--component-record-card-highlight-outline);
  outline-offset: -2px;
}

.empty-hint {
  text-align: center;
  color: var(--text-tertiary);
  padding: 3rem;
}

@media (max-width: 760px) {
  .record-cards-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .modal-callsign-records {
    width: 95%;
    height: calc(var(--vh, 1vh) * 75);
  }

  .modal-body {
    padding: 0.75rem;
    max-height: calc((var(--vh, 1vh) * 80) - 120px);
  }
}
</style>
