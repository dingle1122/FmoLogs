<template>
  <BaseModal
    :visible="visible"
    :title="t('realtime.station.switchTitle')"
    max-width="520px"
    :priority="55"
    @close="emit('close')"
  >
    <div class="station-search-bar">
      <input
        v-model="searchQuery"
        type="text"
        class="fmo-input station-search-input"
        :placeholder="t('common.actions.search')"
        @keyup.enter="handleOnlineSearch"
      />
      <button
        type="button"
        class="fmo-btn fmo-btn-sm refresh-btn"
        :disabled="loading"
        @click="loadStations"
      >
        {{ t('common.actions.refresh') }}
      </button>
    </div>

    <div v-if="loading" class="station-empty">{{ t('common.status.loading') }}</div>
    <div
      v-else-if="filteredStations.length === 0 && onlineStations.length === 0"
      class="station-empty"
    >
      {{ t('common.status.empty') }}
    </div>

    <div v-if="filteredStations.length > 0" class="station-list">
      <div
        v-for="st in filteredStations"
        :key="String(st.uid)"
        class="station-item"
        :class="{ active: String(st.uid) === String(currentStationUid) }"
        @click="selectStation(st)"
      >
        <div class="station-item-main">
          <span class="station-item-name">{{ st.name }}</span>
          <span v-if="pinnedUids.has(String(st.uid))" class="pin-badge">PIN</span>
        </div>
        <div class="station-item-meta">
          <span>UID: {{ st.uid }}</span>
          <span v-if="st.host" class="meta-host">{{ st.host }}:{{ st.port }}</span>
        </div>
      </div>
    </div>

    <div v-if="canOnlineSearch" class="online-import-bar">
      <button
        type="button"
        class="fmo-btn fmo-btn-sm"
        :disabled="onlineLoading"
        @click="handleOnlineSearch"
      >
        {{ onlineLoading ? t('common.status.loading') : t('realtime.station.mapImport') }}
      </button>
    </div>

    <div v-if="onlineStations.length > 0" class="online-list">
      <div v-for="st in onlineStations" :key="st.rawPacket" class="station-item online-item">
        <div class="station-item-main">
          <span class="station-item-name">{{ st.name }} ({{ st.callsign }})</span>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-primary"
            @click="importOnlineStation(st)"
          >
            {{ t('common.actions.import') }}
          </button>
        </div>
        <div class="station-item-meta">
          <span>UID: {{ st.uid }}</span>
          <span class="meta-host">{{ st.host }}:{{ st.port }}</span>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { FmoSourceClient, FmoStationControl, type FmoStationItem } from '@fmologs/adapter-fmo'
import { useBridge, useSources } from '@/bridge'
import { getFmoMapDeviceQueryPath, queryFmoMapStationPackets } from '@/features/realtime/fmoMapApi'
import { parseFmoStationPacket, type ParsedFmoStation } from '@/features/realtime/fmoStationPacket'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { BaseModal, useToast } from '@/ui/primitives'

const props = defineProps<{
  visible: boolean
  currentStationUid?: string | number
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'switched', name: string, uid: string | number): void
}>()

const bridge = useBridge()
const { primarySource } = useSources()
const toast = useToast()

const loading = ref(false)
const onlineLoading = ref(false)
const searchQuery = ref('')
const stations = ref<FmoStationItem[]>([])
const pinnedUids = ref<Set<string>>(new Set())
const onlineStations = ref<ParsedFmoStation[]>([])

const canOnlineSearch = computed(() => Boolean(getFmoMapDeviceQueryPath(searchQuery.value)))

const filteredStations = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = [...stations.value].sort((a, b) => {
    const ap = pinnedUids.value.has(String(a.uid)) ? 1 : 0
    const bp = pinnedUids.value.has(String(b.uid)) ? 1 : 0
    return bp - ap
  })
  if (!q) return list
  return list.filter(
    (s) =>
      String(s.name || '')
        .toLowerCase()
        .includes(q) || String(s.uid).toLowerCase().includes(q)
  )
})

function getStationCtrl(): FmoStationControl | null {
  const id = primarySource.value?.id
  if (!id) return null
  const client = bridge.engine.connections.getClient(id)
  return client instanceof FmoSourceClient ? new FmoStationControl(client) : null
}

async function loadStations() {
  const ctrl = getStationCtrl()
  if (!ctrl) return
  loading.value = true
  try {
    const [all, pinned] = await Promise.all([ctrl.getAllStations(), ctrl.getPinnedStations()])
    stations.value = all
    pinnedUids.value = new Set(pinned.map((s) => String(s.uid)))
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    loading.value = false
  }
}

async function selectStation(st: FmoStationItem) {
  const ctrl = getStationCtrl()
  if (!ctrl) return
  try {
    await ctrl.setCurrentStation(st.uid)
    emit('switched', st.name, st.uid)
    emit('close')
    toast.success(st.name)
  } catch (err) {
    toast.error(translateError(err))
  }
}

async function handleOnlineSearch() {
  if (!canOnlineSearch.value) return
  onlineLoading.value = true
  try {
    const packets = await queryFmoMapStationPackets(searchQuery.value)
    onlineStations.value = packets
      .map((p) => parseFmoStationPacket(p))
      .filter((x): x is ParsedFmoStation => Boolean(x))
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    onlineLoading.value = false
  }
}

async function importOnlineStation(st: ParsedFmoStation) {
  const ctrl = getStationCtrl()
  if (!ctrl) return
  try {
    await ctrl.importRawStationPacket(st.rawPacket)
    toast.success(st.name)
    await loadStations()
  } catch (err) {
    toast.error(translateError(err))
  }
}

watch(
  () => props.visible,
  (vis) => {
    if (vis) {
      onlineStations.value = []
      void loadStations()
    }
  }
)
</script>

<style scoped>
.station-search-bar {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
}

.station-search-input {
  flex: 1;
}

.refresh-btn {
  margin-left: 8px;
  white-space: nowrap;
}

.station-empty {
  padding: 24px 0;
  text-align: center;
  color: var(--text-tertiary);
}

.station-item {
  padding: 10px 12px;
  border-radius: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  cursor: pointer;
  transition: border-color 0.15s;
}

.station-item:hover {
  border-color: var(--component-station-item-hover-border);
}

.station-item.active {
  background: var(--component-station-item-active-bg);
  border-color: var(--component-station-item-active-border);
  color: var(--component-station-item-active-text);
}

.station-item-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.station-item-name {
  font-weight: 600;
  font-size: 0.92rem;
}

.pin-badge {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 0.7rem;
  font-weight: 700;
  background: var(--component-station-item-active-pin-bg);
  color: var(--component-station-item-active-pin-text);
}

.station-item-meta {
  margin-top: 4px;
  font-size: 0.78rem;
  color: var(--text-tertiary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
}

.meta-host {
  margin-left: 10px;
}

.online-import-bar {
  margin-top: 10px;
  text-align: center;
}

.online-list {
  margin-top: 10px;
}
</style>
