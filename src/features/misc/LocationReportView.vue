<template>
  <div class="location-view">
    <div class="location-content">
      <!-- FMO 当前坐标 -->
      <div class="loc-card fmo-card">
        <div class="card-header">
          <span class="card-title">FMO Coordinate</span>
          <button
            type="button"
            class="btn-refresh"
            :disabled="fetchingFmo || !hasFmoClient"
            @click="handleFetchFmo"
          >
            {{ fetchingFmo ? t('common.status.loading') : t('common.actions.refresh') }}
          </button>
        </div>
        <div v-if="fmoCoord" class="coord-display">
          <div class="coord-row">
            <span class="coord-label">LAT</span>
            <span class="coord-value">{{ fmoCoord.latitude.toFixed(6) }}</span>
          </div>
          <div class="coord-row">
            <span class="coord-label">LON</span>
            <span class="coord-value">{{ fmoCoord.longitude.toFixed(6) }}</span>
          </div>
        </div>
        <div v-else class="card-empty">{{ t('common.status.empty') }}</div>
      </div>

      <!-- 当前 GPS 定位 -->
      <div class="loc-card fmo-card">
        <div class="card-header">
          <span class="card-title">GPS</span>
          <button
            type="button"
            class="btn-refresh"
            :disabled="fetchingGps"
            @click="handleRefreshGps"
          >
            {{ fetchingGps ? t('common.status.loading') : t('common.actions.refresh') }}
          </button>
        </div>
        <div v-if="gpsCoord" class="coord-display">
          <div class="coord-row">
            <span class="coord-label">LAT</span>
            <span class="coord-value">{{ gpsCoord.latitude.toFixed(6) }}</span>
          </div>
          <div class="coord-row">
            <span class="coord-label">LON</span>
            <span class="coord-value">{{ gpsCoord.longitude.toFixed(6) }}</span>
          </div>
        </div>
        <div v-else class="card-empty">{{ t('common.status.empty') }}</div>
      </div>

      <!-- 自动上报控制 -->
      <div class="loc-card fmo-card">
        <div class="card-header">
          <span class="card-title">{{ t('nav.location') }}</span>
        </div>

        <div class="setting-row">
          <span class="setting-label">Auto Report</span>
          <label class="toggle-switch">
            <input type="checkbox" :checked="enabled" @change="onToggleEnabled" />
            <span class="toggle-slider"></span>
          </label>
        </div>

        <div class="setting-row">
          <span class="setting-label">Interval</span>
          <input
            v-model.number="sliderIdx"
            type="range"
            min="0"
            :max="LOCATION_INTERVAL_OPTIONS.length - 1"
            class="interval-slider"
            @change="onSliderChange"
          />
          <span class="interval-current">{{ intervalSeconds }}s</span>
        </div>

        <div class="actions-row">
          <button
            type="button"
            class="fmo-btn fmo-btn-primary report-now-btn"
            :disabled="reporting"
            @click="reportNow"
          >
            {{ reporting ? t('common.status.loading') : t('common.actions.sync') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { LOCATION_INTERVAL_OPTIONS } from '@fmologs/app-data'
import {
  FmoDeviceConfigCapability,
  FmoSourceClient,
  type FmoCoordinate
} from '@fmologs/adapter-fmo'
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
const sliderIdx = ref(7)
const fetchingFmo = ref(false)
const fetchingGps = ref(false)
const reporting = ref(false)
const fmoCoord = ref<FmoCoordinate | null>(null)
const gpsCoord = ref<FmoCoordinate | null>(null)

const hasFmoClient = computed(() => {
  const id = primarySource.value?.id
  if (!id) return false
  return bridge.engine.connections.getClient(id) instanceof FmoSourceClient
})

function getDeviceConfig(): FmoDeviceConfigCapability | null {
  const id = primarySource.value?.id
  if (!id) return null
  const client = bridge.engine.connections.getClient(id)
  return client instanceof FmoSourceClient ? new FmoDeviceConfigCapability(client) : null
}

async function handleFetchFmo() {
  const cap = getDeviceConfig()
  if (!cap) return
  fetchingFmo.value = true
  try {
    fmoCoord.value = await cap.getCoordinate()
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    fetchingFmo.value = false
  }
}

async function handleRefreshGps() {
  fetchingGps.value = true
  try {
    const pos = await getPlatform().location.getCurrentPosition()
    gpsCoord.value = { latitude: pos.latitude, longitude: pos.longitude }
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    fetchingGps.value = false
  }
}

async function onToggleEnabled(e: Event) {
  enabled.value = (e.target as HTMLInputElement).checked
  await bridge.appData.location.setEnabled(enabled.value)
}

async function onSliderChange() {
  const sec = LOCATION_INTERVAL_OPTIONS[sliderIdx.value] ?? 600
  intervalSeconds.value = await bridge.appData.location.setIntervalSeconds(sec)
}

async function reportNow() {
  reporting.value = true
  try {
    const pos = await getPlatform().location.getCurrentPosition()
    gpsCoord.value = { latitude: pos.latitude, longitude: pos.longitude }
    const cap = getDeviceConfig()
    if (cap) {
      await cap.setCoordinate(pos.latitude, pos.longitude)
      fmoCoord.value = { latitude: pos.latitude, longitude: pos.longitude }
    }
    toast.success(t('common.actions.save'))
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    reporting.value = false
  }
}

onMounted(async () => {
  await bridge.init()
  const cfg = await bridge.appData.location.load()
  enabled.value = cfg.enabled
  intervalSeconds.value = cfg.intervalSeconds
  const idx = LOCATION_INTERVAL_OPTIONS.findIndex((s) => s >= cfg.intervalSeconds)
  sliderIdx.value = idx >= 0 ? idx : 7
})
</script>

<style scoped>
.location-content {
  max-width: 680px;
  margin: 0 auto;
}

.loc-card {
  padding: 1rem 1.2rem;
  margin-bottom: 12px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.card-title {
  font-size: 1rem;
  font-weight: 600;
}

.btn-refresh {
  padding: 4px 12px;
  font-size: 0.82rem;
  border-radius: 6px;
  border: 1px solid var(--component-location-refresh-border);
  background: transparent;
  color: var(--component-location-refresh-text);
  cursor: pointer;
}

.btn-refresh:hover:not(:disabled) {
  background: var(--component-location-refresh-hover-bg);
  color: var(--theme-text-inverse);
}

.coord-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px solid var(--border-light);
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.coord-label {
  color: var(--text-tertiary);
}

.coord-value {
  font-weight: 700;
}

.card-empty {
  font-size: 0.86rem;
  color: var(--text-tertiary);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
}

.setting-label {
  font-size: 0.9rem;
}

.interval-slider {
  flex: 1;
  margin: 0 12px;
}

.interval-current {
  min-width: 48px;
  text-align: right;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-weight: 600;
  color: var(--component-location-slider-value);
}

.toggle-switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: var(--border-primary);
  border-radius: 24px;
  cursor: pointer;
  transition: 0.2s;
}

.toggle-slider::before {
  position: absolute;
  content: '';
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: #ffffff;
  border-radius: 50%;
  transition: 0.2s;
}

.toggle-switch input:checked + .toggle-slider {
  background-color: var(--component-location-toggle-checked-bg);
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

.actions-row {
  margin-top: 10px;
}

.report-now-btn {
  width: 100%;
}
</style>
