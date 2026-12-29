<template>
  <section class="reachability-panel">
    <DashboardSectionHeader
      :title="t('dashboard.panels.reachabilityInfo')"
      :editing="editing"
      :can-move-up="canMoveUp"
      :can-move-down="canMoveDown"
      @move-up="emit('move-up')"
      @move-down="emit('move-down')"
      @hide="emit('hide')"
    />

    <DashboardCardGrid grid-class="station-info-strip">
      <DashboardInfoCard
        icon="station"
        :title="t('passport.info.relay')"
        :value="deviceInfo?.relay || '--'"
        :subtitle="deviceInfo ? `${deviceInfo.online} / ${deviceInfo.peak}` : '--'"
        :actionable="true"
        :disabled="!deviceInfo || relaySwitching"
        @click="emit('open-relay-modal')"
      />

      <DashboardInfoCard
        icon="radio"
        :title="t('passport.info.callsign')"
        :value="deviceInfo?.call || '--'"
        :subtitle="deviceInfo?.uid ? `No.${deviceInfo.uid}` : t('passport.info.callsign')"
      />

      <DashboardInfoCard
        v-if="deviceInfo?.grid"
        icon="grid"
        :title="t('passport.info.grid')"
        :value="deviceInfo.grid"
      />

      <DashboardInfoCard
        v-if="resolvedGridAddress"
        icon="address"
        :title="resolvedGridAddress"
        :value="resolvedGridAddress"
      />

      <DashboardInfoCard icon="contacts" :title="t('passport.tabs.stamps')">
        <div class="contact-stats-content">
          <strong>{{ stampCount }}/{{ totalHits }}</strong>
          <span>{{ t('passport.tabs.stamps') }}</span>
        </div>
      </DashboardInfoCard>
    </DashboardCardGrid>
  </section>
</template>

<script setup lang="ts">
import type { PassportInfoResponse } from '@fmologs/adapter-passport'
import { t } from '@/i18n'
import DashboardSectionHeader from '../base/DashboardSectionHeader.vue'
import DashboardCardGrid from '../base/DashboardCardGrid.vue'
import DashboardInfoCard from '../base/DashboardInfoCard.vue'

withDefaults(
  defineProps<{
    deviceInfo: PassportInfoResponse | null
    resolvedGridAddress: string
    stampCount: number
    totalHits: number
    relaySwitching?: boolean
    editing?: boolean
    canMoveUp?: boolean
    canMoveDown?: boolean
  }>(),
  {
    relaySwitching: false,
    editing: false,
    canMoveUp: false,
    canMoveDown: false
  }
)

const emit = defineEmits<{
  (e: 'open-relay-modal'): void
  (e: 'move-up'): void
  (e: 'move-down'): void
  (e: 'hide'): void
}>()
</script>

<style scoped>
.reachability-panel {
  flex-shrink: 0;
  border-radius: 10px;
  background: transparent;
  overflow: visible;
}
</style>
