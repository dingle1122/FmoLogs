<template>
  <BaseModal
    :visible="visible"
    :title="callsign ? `${callsign} (${records.length})` : ''"
    :priority="10"
    max-width="620px"
    @close="emit('close')"
  >
    <div v-if="loading" class="history-state">{{ t('common.status.loading') }}</div>
    <div v-else-if="records.length === 0" class="history-state">{{ t('common.status.empty') }}</div>
    <div v-else class="history-list">
      <div
        v-for="rec in records"
        :key="rec.id"
        class="history-card"
        :class="{ 'history-card-today': rec.utcDate === todayUtc }"
      >
        <div class="history-card-top">
          <span class="history-time">{{ formatUtcDateTime(rec.timestamp) }} UTC</span>
          <span class="history-mode">{{ rec.mode || '-' }}</span>
        </div>
        <div class="history-card-meta">
          <span>{{ rec.fromCallsign }} &rarr; {{ rec.toCallsign }}</span>
          <span v-if="rec.freqHz" class="meta-sep">{{ formatFreqMhz(rec.freqHz) }}</span>
          <span v-if="rec.toGrid" class="meta-sep">{{ rec.toGrid }}</span>
          <span v-if="rec.relayName" class="meta-sep">{{ rec.relayName }}</span>
        </div>
        <div v-if="rec.comment" class="history-comment">{{ rec.comment }}</div>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatUtcDate, type StandardQsoRecord } from '@fmologs/qso-core'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import { formatFreqMhz, formatUtcDateTime } from '@/i18n/format'
import BaseModal from '@/ui/primitives/BaseModal.vue'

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
const todayUtc = computed(() => formatUtcDate(Math.floor(Date.now() / 1000)))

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
    } finally {
      loading.value = false
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.history-state {
  padding: 24px 0;
  text-align: center;
  color: var(--text-tertiary);
}

.history-card {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--component-record-card-bg);
  border: 1px solid var(--component-record-card-border);
  margin-bottom: 8px;
}

.history-card-today {
  background: var(--component-record-card-today-bg);
  border-color: var(--component-record-card-today-border);
}

.history-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.8rem;
  color: var(--text-tertiary);
}

.history-time {
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.history-mode {
  font-weight: 600;
  color: var(--text-secondary);
}

.history-card-meta {
  margin-top: 4px;
  font-size: 0.86rem;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  color: var(--text-primary);
}

.meta-sep {
  margin-left: 10px;
  color: var(--text-secondary);
}

.history-comment {
  margin-top: 4px;
  font-size: 0.82rem;
  color: var(--text-secondary);
}
</style>
