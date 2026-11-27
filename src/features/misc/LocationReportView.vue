<template>
  <div class="location-view">
    <h2 class="page-title">{{ t('nav.location') }}</h2>

    <div class="card-block fmo-card">
      <div class="row-between">
        <span class="label-text">{{ t('nav.location') }}</span>
        <input type="checkbox" :checked="enabled" @change="onToggleEnabled" />
      </div>

      <div class="interval-row">
        <label class="label-text">Interval (s): {{ intervalSeconds }}s</label>
        <select
          class="fmo-input interval-select"
          :value="intervalSeconds"
          @change="onIntervalChange"
        >
          <option v-for="sec in LOCATION_INTERVAL_OPTIONS" :key="sec" :value="sec">
            {{ sec }}s
          </option>
        </select>
      </div>

      <div class="actions-row">
        <button type="button" class="fmo-btn fmo-btn-primary" @click="reportNow">
          {{ t('common.actions.sync') }}
        </button>
      </div>

      <div v-if="lastCoords" class="coords-box">
        Lat: {{ lastCoords.lat.toFixed(6) }}, Lon: {{ lastCoords.lon.toFixed(6) }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { LOCATION_INTERVAL_OPTIONS } from '@fmologs/app-data'
import { FmoDeviceConfigCapability, FmoSourceClient } from '@fmologs/adapter-fmo'
import { useBridge, useSources } from '@/bridge'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { getPlatform } from '@/platform'
import { useToast } from '@/ui/primitives'

const bridge = useBridge()
const { primarySource } = useSources()
const toast = useToast()

const enabled = ref(false)
const intervalSeconds = ref(600)
const lastCoords = ref<{ lat: number; lon: number } | null>(null)

async function onToggleEnabled(e: Event) {
  enabled.value = (e.target as HTMLInputElement).checked
  await bridge.appData.location.setEnabled(enabled.value)
}

async function onIntervalChange(e: Event) {
  const val = Number((e.target as HTMLSelectElement).value)
  intervalSeconds.value = await bridge.appData.location.setIntervalSeconds(val)
}

async function reportNow() {
  try {
    const pos = await getPlatform().location.getCurrentPosition()
    lastCoords.value = { lat: pos.latitude, lon: pos.longitude }
    const id = primarySource.value?.id
    if (id) {
      const client = bridge.engine.connections.getClient(id)
      if (client instanceof FmoSourceClient) {
        const cfgCap = new FmoDeviceConfigCapability(client)
        await cfgCap.setCoordinate(pos.latitude, pos.longitude)
      }
    }
    toast.success(t('common.actions.save'))
  } catch (err) {
    toast.error(translateError(err))
  }
}

onMounted(async () => {
  await bridge.init()
  const cfg = await bridge.appData.location.load()
  enabled.value = cfg.enabled
  intervalSeconds.value = cfg.intervalSeconds
})
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.card-block {
  padding: 16px;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.label-text {
  font-size: 0.9rem;
  color: var(--text-primary);
}

.interval-row {
  margin-bottom: 14px;
}

.interval-select {
  margin-top: 6px;
}

.actions-row {
  display: flex;
  justify-content: flex-end;
}

.coords-box {
  margin-top: 12px;
  padding: 10px;
  border-radius: 8px;
  background: var(--theme-surface-subtle);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.84rem;
}
</style>
