<template>
  <Teleport to="body">
    <div v-if="visible" class="modal-overlay" @click.self="emit('close')">
      <div class="modal modal-callsign-records">
        <div class="modal-header">
          <div class="friend-callsign">
            {{ callsign }}
            <span class="contact-count">&nbsp;x{{ records.length }}</span>
          </div>
          <button type="button" class="close-btn" @click="emit('close')">&times;</button>
        </div>

        <div class="modal-body">
          <div v-if="loading" class="empty-hint">{{ t('common.status.loading') }}</div>
          <div v-else-if="records.length === 0" class="empty-hint">
            {{ t('common.status.empty') }}
          </div>
          <div v-else class="record-cards-grid">
            <div v-for="rec in records" :key="rec.id" class="record-col">
              <div class="record-card" :class="{ 'today-record': rec.utcDate === todayUtc }">
                <div class="record-row">
                  <span class="record-label">{{ t('logs.columns.utcTime') }}:</span>
                  <span class="record-value">{{ formatUtcDateTime(rec.timestamp) }}</span>
                </div>
                <div v-if="rec.freqHz" class="record-row">
                  <span class="record-label">{{ t('logs.columns.freq') }}:</span>
                  <span class="record-value">{{ formatFreqMhz(rec.freqHz) }}</span>
                </div>
                <div v-if="rec.mode" class="record-row">
                  <span class="record-label">{{ t('logs.columns.mode') }}:</span>
                  <span class="record-value">{{ rec.mode }}</span>
                </div>
                <div v-if="rec.toGrid" class="record-row">
                  <span class="record-label">{{ t('logs.columns.grid') }}:</span>
                  <span class="record-value">
                    <span>{{ rec.toGrid }}</span>
                    <span v-if="gridAddrMap[rec.toGrid]" class="address-line">
                      {{ gridAddrMap[rec.toGrid] }}
                    </span>
                  </span>
                </div>
                <div v-if="rec.relayName" class="record-row">
                  <span class="record-label">{{ t('logs.columns.relay') }}:</span>
                  <span class="record-value">{{ rec.relayName }}</span>
                </div>
                <div v-if="rec.comment" class="record-row">
                  <span class="record-label">{{ t('logs.columns.comment') }}:</span>
                  <span class="record-value">{{ rec.comment }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, toRef, watch } from 'vue'
import { formatUtcDate, type StandardQsoRecord } from '@fmologs/qso-core'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import { formatFreqMhz, formatUtcDateTime } from '@/i18n/format'
import { resolveGridAddress } from '@/services/gridService'
import { useModalBackHandler } from '@/ui/primitives'

const props = defineProps<{
  visible: boolean
  callsign: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const bridge = useBridge()
const loading = ref(false)
const records = ref<StandardQsoRecord[]>([])
const gridAddrMap = reactive<Record<string, string>>({})
const todayUtc = computed(() => formatUtcDate(Math.floor(Date.now() / 1000)))

const visibleRef = toRef(props, 'visible')
const { registerModal } = useModalBackHandler([visibleRef])
const unregister = registerModal(
  () => props.visible,
  () => emit('close'),
  10
)

onUnmounted(() => {
  unregister()
})

watch(
  () => [props.visible, props.callsign],
  async ([vis, cs]) => {
    if (!vis || !cs) {
      records.value = []
      return
    }
    loading.value = true
    try {
      const fromCallsigns = bridge.viewScope.activeQueryCallsigns.value
      const page = await bridge.engine.queryPage({
        fromCallsigns: fromCallsigns.length > 0 ? fromCallsigns : undefined,
        keyword: String(cs).trim().toUpperCase(),
        page: 1,
        pageSize: 200
      })
      const target = String(cs).trim().toUpperCase()
      records.value = page.items.filter((r) => r.toCallsign === target || r.fromCallsign === target)
      for (const r of records.value) {
        if (r.toGrid && !(r.toGrid in gridAddrMap)) {
          gridAddrMap[r.toGrid] = ''
          const addr = await resolveGridAddress(r.toGrid)
          if (addr) {
            gridAddrMap[r.toGrid] = [addr.province, addr.city, addr.district]
              .filter(Boolean)
              .join('-')
          }
        }
      }
    } finally {
      loading.value = false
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
  padding: 1rem;
  border-bottom: 1px solid var(--border-light);
}

.friend-callsign {
  font-size: 1.1rem;
  font-weight: 600;
  font-family: 'IntelOneMono', ui-monospace, monospace;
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

.record-cards-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.record-col {
  width: 50%;
  padding: 6px;
}

.record-card {
  background: var(--component-record-card-bg);
  border: 1px solid var(--component-record-card-border);
  border-radius: 8px;
  padding: 0.75rem;
  height: 100%;
}

.record-card.today-record {
  background: var(--component-record-card-today-bg);
  border-color: var(--component-record-card-today-border);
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
  width: 72px;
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

.empty-hint {
  text-align: center;
  color: var(--text-tertiary);
  padding: 3rem;
}

@media (max-width: 760px) {
  .record-col {
    width: 100%;
  }

  .modal-callsign-records {
    width: 95%;
    height: calc(var(--vh, 1vh) * 75);
  }
}
</style>
