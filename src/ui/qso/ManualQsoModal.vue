<template>
  <BaseModal
    :visible="visible"
    :title="t('common.actions.add')"
    max-width="520px"
    @close="emit('close')"
  >
    <form class="manual-form" @submit.prevent="handleSubmit">
      <div class="form-row">
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.fromCallsign') }} *</label>
          <CallsignInput v-model="form.fromCallsign" placeholder="BG1AAA" />
        </div>
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.toCallsign') }} *</label>
          <CallsignInput v-model="form.toCallsign" placeholder="BH4BBB" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.freq') }} (MHz)</label>
          <input
            v-model="form.freqMhz"
            type="number"
            step="0.0001"
            class="fmo-input"
            placeholder="145.4500"
          />
        </div>
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.mode') }}</label>
          <input v-model="form.mode" type="text" class="fmo-input" placeholder="FM / FMO / SSB" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.grid') }}</label>
          <input v-model="form.toGrid" type="text" class="fmo-input" placeholder="OM89" />
        </div>
        <div class="form-field">
          <label class="form-label">{{ t('logs.columns.relay') }}</label>
          <input v-model="form.relayName" type="text" class="fmo-input" />
        </div>
      </div>

      <div class="form-field-full">
        <label class="form-label">{{ t('logs.columns.comment') }}</label>
        <input v-model="form.comment" type="text" class="fmo-input" />
      </div>
    </form>

    <template #footer>
      <div class="modal-footer-btns">
        <button type="button" class="fmo-btn" @click="emit('close')">
          {{ t('common.actions.cancel') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-primary submit-btn"
          :disabled="submitting"
          @click="handleSubmit"
        >
          {{ t('common.actions.save') }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { buildManualQsoRawInput } from '@fmologs/qso-core'
import { extractSourceCallsign, useBridge, useSources } from '@/bridge'
import { t } from '@/i18n'
import { translateError } from '@/i18n/errors'
import { BaseModal, CallsignInput, useToast } from '@/ui/primitives'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved'): void
}>()

const bridge = useBridge()
const { primarySource } = useSources()
const toast = useToast()
const submitting = ref(false)

const form = reactive({
  fromCallsign: '',
  toCallsign: '',
  freqMhz: '',
  mode: 'FM',
  toGrid: '',
  relayName: '',
  comment: ''
})

watch(
  () => props.visible,
  (vis) => {
    if (vis && !form.fromCallsign && primarySource.value) {
      form.fromCallsign = extractSourceCallsign(primarySource.value) || ''
    }
  }
)

async function handleSubmit() {
  if (!form.fromCallsign.trim() || !form.toCallsign.trim()) {
    toast.warning(t('errors.ERR_MISSING_CALLSIGN'))
    return
  }
  submitting.value = true
  try {
    const freqNum = Number(form.freqMhz)
    const freqHz = Number.isFinite(freqNum) && freqNum > 0 ? Math.round(freqNum * 1_000_000) : null
    const raw = buildManualQsoRawInput({
      timestamp: Math.floor(Date.now() / 1000),
      fromCallsign: form.fromCallsign,
      toCallsign: form.toCallsign,
      freqHz,
      mode: form.mode,
      toGrid: form.toGrid,
      relayName: form.relayName,
      comment: form.comment
    })
    const res = await bridge.engine.ingest([raw], {
      sourceType: 'manual',
      dedupPolicy: 'exact-event',
      sourceAddressId: primarySource.value?.id
    })
    if (res.quarantined > 0) {
      toast.error(t('errors.ERR_UNKNOWN'))
      return
    }
    form.toCallsign = ''
    form.toGrid = ''
    form.comment = ''
    emit('saved')
    emit('close')
  } catch (err) {
    toast.error(translateError(err))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.form-row {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.form-field {
  flex: 1 1 180px;
  margin: 6px;
}

.form-field-full {
  margin-top: 10px;
}

.form-label {
  display: block;
  margin-bottom: 4px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.modal-footer-btns {
  display: flex;
  justify-content: flex-end;
}

.submit-btn {
  margin-left: 10px;
}
</style>
