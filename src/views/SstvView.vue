<template>
  <div class="sstv-view">
    <div class="sstv-layout">
      <main class="sstv-main">
        <section class="card">
          <div class="workspace-header">
            <span class="card-title">SSTV</span>
            <div class="actions">
              <select
                v-model="inputSource"
                class="field source-select"
                :disabled="busy || liveActive || liveStarting"
                :aria-label="t('sstv.sourceLabel')"
              >
                <option value="fmo">{{ t('sstv.sourceFmoShort') }}</option>
                <option v-if="microphoneAvailable" value="microphone">
                  {{ t('sstv.sourceMicrophoneShort') }}
                </option>
                <option value="file">{{ t('sstv.sourceFileShort') }}</option>
              </select>
              <button
                v-if="inputSource === 'file'"
                class="btn-secondary"
                :disabled="busy || liveActive || liveStarting"
                @click="fileInput?.click()"
              >
                {{ t('sstv.selectFile') }}
              </button>
              <button
                v-else
                class="btn-secondary"
                :disabled="busy || liveStarting || liveStopping"
                @click="toggleLive"
              >
                {{ liveActive ? t('sstv.stopListen') : t('sstv.startListen') }}
              </button>
              <button class="btn-secondary mobile-history-button" @click="openMobileHistory">
                {{ t('sstv.history') }}
                <span class="mobile-history-count">{{ history.length }}</span>
              </button>
              <input
                ref="fileInput"
                class="file-input"
                type="file"
                accept=".wav,audio/wav"
                @change="loadFile"
              />
            </div>
          </div>
          <div ref="resultSection" class="result-section">
            <div class="image-wrap">
              <canvas
                v-show="liveCanvasVisible"
                ref="liveCanvasRef"
                class="live-canvas"
                :aria-label="t('sstv.decodedImageAlt')"
              />
              <img
                v-if="!liveCanvasVisible && imageUrl"
                :src="imageUrl"
                :alt="t('sstv.decodedImageAlt')"
              />
              <span v-else-if="!liveCanvasVisible" class="image-placeholder">{{
                t('sstv.placeholder')
              }}</span>
              <span v-if="currentHistory" class="active-history-label">
                {{ t('sstv.historyBadge') }}
                <strong>{{ historyName(currentHistory) }}</strong>
              </span>
            </div>
            <div class="result-bar">
              <div class="result-status" role="status">{{ resultStatus }}</div>
              <div class="result-actions">
                <button
                  v-if="currentHistory"
                  class="btn-secondary"
                  :disabled="historyBusy"
                  @click="renameHistory(currentHistory)"
                >
                  {{ t('sstv.actions.rename') }}
                </button>
                <button
                  v-if="currentHistory"
                  class="btn-secondary"
                  :disabled="historyBusy"
                  @click="removeHistory(currentHistory)"
                >
                  {{ t('sstv.actions.delete') }}
                </button>
                <button class="btn-secondary" :disabled="!result || busy" @click="clearResult">
                  {{ t('sstv.actions.clear') }}
                </button>
                <button
                  class="btn-secondary"
                  :disabled="!result || busy || exportBusy"
                  @click="downloadImage"
                >
                  {{ t('sstv.actions.exportPng') }}
                </button>
              </div>
            </div>
            <form
              v-if="
                !selectedHistoryIds.length &&
                currentHistory &&
                renameIds.length === 1 &&
                renameIds[0] === currentHistory.id
              "
              class="rename-form result-rename"
              @submit.prevent="applyRename"
            >
              <label for="current-history-name">{{ t('sstv.renameLabel') }}</label>
              <input
                id="current-history-name"
                v-model="renameValue"
                class="field rename-input"
                maxlength="80"
                required
              />
              <button class="btn-secondary" :disabled="historyBusy || !renameValue.trim()">
                {{ t('sstv.actions.save') }}
              </button>
              <button class="btn-secondary" type="button" @click="renameIds = []">
                {{ t('sstv.actions.cancel') }}
              </button>
            </form>
            <div v-if="result" class="result-info">
              <span>{{ modeName }}</span>
            </div>
          </div>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <details class="advanced">
            <summary>{{ t('sstv.advanced.title') }}</summary>
            <div v-if="inputSource === 'file' && fileName" class="file-info">
              {{ fileName }} · {{ duration.toFixed(1) }} {{ t('sstv.advanced.secondsSuffix') }}
            </div>
            <p v-if="liveActive" class="setting-hint">
              {{ t('sstv.advanced.liveHint') }}
            </p>
            <div v-if="result" class="diagnostics">
              <div class="diagnostics-title">{{ t('sstv.advanced.diagnosticsTitle') }}</div>
              <div class="diagnostics-grid">
                <span>{{ t('sstv.advanced.mode') }}</span
                ><strong>{{ modeName }}</strong> <span>{{ t('sstv.advanced.imageSize') }}</span
                ><strong>{{ result.width }} × {{ result.height }}</strong>
                <span>{{ t('sstv.advanced.decodedRows') }}</span
                ><strong>{{ result.decodedRows }}/{{ result.height }}</strong>
                <span>{{ t('sstv.advanced.startTime') }}</span
                ><strong
                  >{{ result.startSeconds.toFixed(3) }}
                  {{ t('sstv.advanced.secondsSuffix') }}</strong
                >
                <span>{{ t('sstv.advanced.freqOffset') }}</span
                ><strong>{{ Math.round(result.frequencyOffsetHz) }} Hz</strong>
                <span>{{ t('sstv.advanced.sampleRate') }}</span
                ><strong>{{
                  result.sampleRate ? `${result.sampleRate} Hz` : t('sstv.advanced.unknown')
                }}</strong>
              </div>
              <div v-if="visibleWarnings.length" class="diagnostics-warnings">
                <div class="diagnostics-title">{{ t('sstv.advanced.warningsTitle') }}</div>
                <p class="setting-hint diagnostics-summary" :title="visibleWarnings.join('；')">
                  {{ visibleWarnings.join('；') }}
                </p>
              </div>
            </div>
            <div class="setting-row">
              <label class="setting-label" for="sstv-mode">{{
                t('sstv.advanced.decodeMode')
              }}</label>
              <select id="sstv-mode" v-model="modeId" class="field">
                <option value="auto">{{ t('sstv.advanced.autoDetect') }}</option>
                <option v-for="mode in SSTV_MODES" :key="mode.id" :value="mode.id">
                  {{ mode.name }}
                </option>
              </select>
            </div>
            <div v-if="inputSource === 'microphone'" class="setting-row">
              <div>
                <label class="setting-label" for="sstv-microphone">{{
                  t('sstv.advanced.micDevice')
                }}</label>
                <div class="setting-hint">{{ t('sstv.advanced.micDeviceHint') }}</div>
              </div>
              <select
                id="sstv-microphone"
                v-model="microphoneDeviceId"
                class="field"
                :disabled="liveStarting || liveStopping"
                @change="handleMicrophoneChange"
              >
                <option value="">{{ t('sstv.advanced.auto') }}</option>
                <option
                  v-for="device in microphoneDevices"
                  :key="device.deviceId"
                  :value="device.deviceId"
                >
                  {{ microphoneLabel(device) }}
                </option>
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-label" for="sstv-start">{{
                  t('sstv.advanced.startTimeLabel')
                }}</label>
                <div class="setting-hint">{{ t('sstv.advanced.startTimeHint') }}</div>
              </div>
              <input
                id="sstv-start"
                v-model="startInput"
                class="field offset"
                type="number"
                min="0"
                step="0.001"
                :placeholder="t('sstv.advanced.auto')"
              />
            </div>
            <button
              v-if="samples.length"
              class="btn-secondary reparse"
              :disabled="busy || liveActive || liveStarting"
              @click="decode"
            >
              {{ t('sstv.actions.reparse') }}
            </button>
          </details>
        </section>
      </main>

      <aside class="history-sidebar" :aria-label="t('sstv.history')">
        <SstvHistoryPanel
          :history="history"
          :busy="busy"
          :history-busy="historyBusy"
          :history-error="historyError"
          :manage="historyManage"
          :selected-ids="selectedHistoryIds"
          :selected-history-id="selectedHistoryId"
          :all-selected="allHistorySelected"
          :rename-ids="renameIds"
          :rename-value="renameValue"
          variant="sidebar"
          @select="handleHistoryClick"
          @manage="enterHistorySelection"
          @toggle-all="toggleAllHistory"
          @rename-selected="beginRenameSelected"
          @download-selected="downloadSelectedHistory"
          @delete-selected="removeSelectedHistory"
          @cancel-selection="clearHistorySelection"
          @clear-all="clearAllHistory"
          @apply-rename="applyRename"
          @cancel-rename="renameIds = []"
          @update:rename-value="renameValue = $event"
        />
      </aside>
    </div>

    <Teleport to="body">
      <Transition name="mobile-history">
        <div
          v-if="showMobileHistory"
          class="mobile-history-overlay"
          @click.self="closeMobileHistory"
        >
          <section
            ref="mobileHistorySheet"
            class="mobile-history-sheet"
            role="dialog"
            aria-modal="true"
            :aria-label="t('sstv.history')"
          >
            <SstvHistoryPanel
              :history="history"
              :busy="busy"
              :history-busy="historyBusy"
              :history-error="historyError"
              :manage="historyManage"
              :selected-ids="selectedHistoryIds"
              :selected-history-id="selectedHistoryId"
              :all-selected="allHistorySelected"
              :rename-ids="renameIds"
              :rename-value="renameValue"
              variant="sheet"
              closeable
              @select="handleHistoryClick"
              @manage="enterHistorySelection"
              @toggle-all="toggleAllHistory"
              @rename-selected="beginRenameSelected"
              @download-selected="downloadSelectedHistory"
              @delete-selected="removeSelectedHistory"
              @cancel-selection="clearHistorySelection"
              @clear-all="clearAllHistory"
              @apply-rename="applyRename"
              @cancel-rename="renameIds = []"
              @update:rename-value="renameValue = $event"
              @close="closeMobileHistory"
            />
          </section>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { t } from '@/i18n'
import { decodeSstv, type DecodedImage } from '@/features/sstv/core/imageDecoder'
import { readPcmWav } from '@/features/sstv/core/wavReader'
import { readBlobAsArrayBuffer } from '@/utils/blobReader'
import { SSTV_MODES } from '@/features/sstv/core/sstvModes'
import type { SstvModeId } from '@/features/sstv/core/sstvTypes'
import {
  deleteSstvHistories,
  listSstvHistory,
  renameSstvHistories,
  saveSstvHistory
} from '@/features/sstv/services/sstvHistory'
import { createSstvZip, historyImageName } from '@/features/sstv/services/sstvZip'
import type { SstvHistoryEntry } from '@/features/sstv/services/sstvHistory'
import SstvHistoryPanel from '../components/sstv/SstvHistoryPanel.vue'
import { getPlatform } from '../platform'
import { getNativeMicrophonePlugin, isNativeMicrophoneAvailable } from '../platform/runtime'
import { useAudioPlayerStore } from '../stores/audioPlayerStore'
import { useSettingsStore } from '../stores/settingsStore'
import confirmDialog from '../composables/useConfirm'
import { useModalBackHandler, registerModal } from '../composables/useModalBackHandler'

const NativeMicrophone = getNativeMicrophonePlugin()

const modeId = ref<SstvModeId | 'auto'>('auto')
const inputSource = ref<'fmo' | 'microphone' | 'file'>('fmo')
const microphoneDevices = ref<Array<{ deviceId: string; label: string; type?: string }>>([])
const microphoneDeviceId = ref('')
const microphoneUnavailable = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const resultSection = ref<HTMLElement | null>(null)
const startInput = ref('')
const fileName = ref('')
const resultFileName = ref('')
const duration = ref(0)
const sampleRate = ref(0)
const samples = shallowRef<Float32Array>(new Float32Array())
const imageUrl = ref('')
const liveCanvasRef = ref<HTMLCanvasElement | null>(null)
const liveCanvasVisible = ref(false)
const result = shallowRef<DecodedImage | null>(null)
const livePreview = ref(false)
const busy = ref(false)
const exportBusy = ref(false)
const audioStore = useAudioPlayerStore()
const settingsStore = useSettingsStore()
const liveActive = ref(false)
const liveStarting = ref(false)
const liveStopping = ref(false)
const liveStatus = ref('')
let liveWorker: Worker | null = null
let unsubscribePcm: (() => Promise<void>) | null = null
let unsubscribeStatus: (() => void) | null = null
let liveGeneration = 0
let ownedAudioStart: Promise<void> | null = null
let stopPromise: Promise<void> | null = null
let mounted = false
let historyRequestId = 0
let previewRenderId = 0
let previewObjectUrl = ''
let previewCanvas: HTMLCanvasElement | null = null
let previewContext: CanvasRenderingContext2D | null = null
let microphoneStream: MediaStream | null = null
let microphoneContext: AudioContext | null = null
let microphoneSource: MediaStreamAudioSourceNode | null = null
let microphoneProcessor: ScriptProcessorNode | null = null
let microphoneSink: GainNode | null = null
let microphoneHighpass: BiquadFilterNode | null = null
let microphoneLowpass: BiquadFilterNode | null = null
let microphoneOffset = 0
let microphoneGeneration = 1
let microphoneLastProcessTime = 0
let microphoneNoiseFloor = 0.004
let nativeMicrophoneHandle: { remove: () => Promise<void> } | null = null
const error = ref('')
const historyError = ref('')
const historyBusy = ref(false)
const historyManage = ref(false)
const selectedHistoryIds = ref<number[]>([])
const renameIds = ref<number[]>([])
const renameValue = ref('')
const selectedHistoryId = ref<number | null>(null)
const showMobileHistory = ref(false)
const mobileHistorySheet = ref<HTMLElement | null>(null)
const history = shallowRef<Array<SstvHistoryEntry & { preview: string }>>([])
const handleDeviceChange = () => void refreshMicrophones()
const currentHistory = computed(
  () => history.value.find((item) => item.id === selectedHistoryId.value) ?? null
)
const modeName = computed(() => (result.value ? SSTV_MODES[result.value.mode].name : ''))
const inputSourceName = computed(() =>
  inputSource.value === 'microphone'
    ? t('sstv.sourceMicrophone')
    : inputSource.value === 'fmo'
      ? t('sstv.sourceFmo')
      : t('sstv.sourceFile')
)
const microphoneAvailable = computed(
  () =>
    !microphoneUnavailable.value &&
    typeof window !== 'undefined' &&
    (isNativeMicrophoneAvailable() ||
      (window.isSecureContext && !!navigator.mediaDevices?.getUserMedia))
)
const allHistorySelected = computed(
  () =>
    history.value.length > 0 &&
    history.value.every(
      (item) => item.id !== undefined && selectedHistoryIds.value.includes(item.id)
    )
)
const resultStatus = computed(() => {
  if (busy.value) return t('sstv.status.decoding')
  if (liveActive.value || liveStarting.value || liveStopping.value) {
    return liveStatus.value || t('sstv.status.starting')
  }
  if (result.value)
    return livePreview.value ? t('sstv.status.unsavedPreview') : t('sstv.status.done')
  return t('sstv.status.waitingAudio')
})
const visibleWarnings = computed(() =>
  (result.value?.warnings || []).filter(
    (warning) =>
      !livePreview.value ||
      (!warning.startsWith('音频不足') && !warning.toLowerCase().startsWith('insufficient audio'))
  )
)

function microphoneLabel(device: { label: string; type?: string; deviceId: string }) {
  const name = device.label || t('sstv.errors.micFallbackName', { id: device.deviceId.slice(0, 6) })
  return device.type ? `${device.type} · ${name}` : name
}

function revokePreviewObjectUrl() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl)
    previewObjectUrl = ''
  }
}

async function refreshHistory() {
  const requestId = ++historyRequestId
  try {
    const entries = await listSstvHistory()
    if (!mounted || requestId !== historyRequestId) return
    const previous = history.value
    history.value = entries.map((entry) => ({
      ...entry,
      preview: URL.createObjectURL(entry.image)
    }))
    if (!entries.length) {
      historyManage.value = false
      selectedHistoryIds.value = []
      renameIds.value = []
    }
    if (selectedHistoryId.value !== null) {
      const selected = history.value.find((item) => item.id === selectedHistoryId.value)
      if (selected) {
        revokePreviewObjectUrl()
        imageUrl.value = selected.preview
      } else {
        revokePreviewObjectUrl()
        imageUrl.value = ''
        result.value = null
        selectedHistoryId.value = null
      }
    }
    for (const item of previous) URL.revokeObjectURL(item.preview)
    historyError.value = ''
  } catch (err) {
    if (requestId !== historyRequestId) return
    historyError.value = err instanceof Error ? err.message : t('sstv.errors.loadHistoryFailed')
  }
}

onMounted(() => {
  mounted = true
  window.addEventListener('keydown', handleGlobalKeydown)
  refreshHistory()
  navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange)
})
onBeforeUnmount(() => {
  mounted = false
  historyRequestId++
  previewRenderId++
  revokePreviewObjectUrl()
  previewCanvas = null
  previewContext = null
  window.removeEventListener('keydown', handleGlobalKeydown)
  _unregisterMobileHistory()
  void stopLive()
  navigator.mediaDevices?.removeEventListener('devicechange', handleDeviceChange)
  for (const item of history.value) URL.revokeObjectURL(item.preview)
})

watch(inputSource, (source) => {
  if (source === 'microphone') {
    microphoneUnavailable.value = false
    void refreshMicrophones(true)
  }
})

watch(
  microphoneAvailable,
  (available) => {
    if (!available && inputSource.value === 'microphone') inputSource.value = 'fmo'
  },
  { immediate: true }
)

useModalBackHandler([showMobileHistory])
const _unregisterMobileHistory = registerModal(
  () => showMobileHistory.value,
  () => closeMobileHistory(),
  50
)

function stopLive(message = t('sstv.status.stopped')): Promise<void> {
  if (stopPromise) return stopPromise
  const activeSourceName = inputSourceName.value
  liveGeneration++
  liveActive.value = false
  liveStarting.value = false
  liveStopping.value = true
  unsubscribeStatus?.()
  unsubscribeStatus = null
  const worker = liveWorker
  liveWorker = null
  const unsubscribe = unsubscribePcm
  unsubscribePcm = null
  const audioStart = ownedAudioStart
  ownedAudioStart = null
  stopPromise = (async () => {
    const flush = worker
      ? new Promise<void>((resolve) => {
          const saves: Promise<void>[] = []
          const timer = setTimeout(() => {
            worker.terminate()
            historyError.value = t('sstv.errors.saveUnfinishedTimeout')
            resolve()
          }, 15000)
          worker.onmessage = (event) => {
            if (event.data.type === 'result')
              saves.push(displayAndSave(event.data.result as DecodedImage, activeSourceName))
            else if (event.data.type === 'stopped') {
              clearTimeout(timer)
              worker.terminate()
              void Promise.all(saves).then(() => resolve())
            }
          }
          worker.onerror = () => {
            clearTimeout(timer)
            worker.terminate()
            resolve()
          }
          worker.postMessage({ type: 'stop' })
        })
      : Promise.resolve()
    if (unsubscribe) {
      try {
        await unsubscribe()
      } catch (err) {
        console.warn('[SSTV] 停止音频采集失败', err)
      }
    }
    if (audioStart) {
      try {
        await audioStart
        await audioStore.stopAudio()
      } catch (err) {
        console.warn('[SSTV] 关闭音频失败', err)
      }
    }
    await flush
    liveStatus.value = message
  })().finally(() => {
    liveStopping.value = false
    stopPromise = null
  })
  return stopPromise
}

async function toggleLive() {
  if (liveActive.value) {
    await stopLive()
    return
  }
  if (liveStarting.value || liveStopping.value) return
  if (inputSource.value === 'fmo' && !audioStore.isPlaying && !settingsStore.fmoAddress) {
    error.value = t('sstv.errors.configureFmoFirst')
    return
  }
  error.value = ''
  liveStarting.value = true
  const run = ++liveGeneration
  try {
    const worker = new Worker(
      new URL('../features/sstv/workers/sstvRealtime.worker.ts', import.meta.url),
      { type: 'module' }
    )
    liveWorker = worker
    let queuedChunks = 0
    let dropping = false
    worker.onmessage = (event) => {
      if (run !== liveGeneration) return
      const message = event.data
      if (message.type === 'ack') queuedChunks = Math.max(0, queuedChunks - 1)
      else if (message.type === 'progress')
        liveStatus.value = message.inferred
          ? t('sstv.status.receivingInferred', {
              mode: SSTV_MODES[message.mode as SstvModeId].name
            })
          : t('sstv.status.receivingProgress', {
              mode: SSTV_MODES[message.mode as SstvModeId].name,
              progress: message.progress
            })
      else if (message.type === 'waiting') liveStatus.value = t('sstv.status.waitingSignal')
      else if (message.type === 'notice') liveStatus.value = message.message
      else if (message.type === 'started') {
        livePreview.value = true
        liveCanvasVisible.value = false
        selectedHistoryId.value = null
        previewRenderId++
        revokePreviewObjectUrl()
        imageUrl.value = ''
        result.value = null
        resultFileName.value = inputSourceName.value
      } else if (message.type === 'preview') {
        try {
          renderLivePreview(message.result as DecodedImage, inputSourceName.value)
          if (run === liveGeneration) livePreview.value = true
        } catch (err) {
          if (run === liveGeneration) {
            error.value = err instanceof Error ? err.message : t('sstv.errors.previewFailed')
          }
        }
      } else if (message.type === 'result')
        void displayAndSave(message.result as DecodedImage, inputSourceName.value)
    }
    worker.onerror = () => {
      error.value = t('sstv.errors.workerError')
      void stopLive(t('sstv.status.stopped'))
    }
    const postPcmChunk = (
      samplesBuffer: ArrayBuffer,
      rate: number,
      generation: number,
      sampleOffset: number
    ) => {
      if (run !== liveGeneration) return
      if (queuedChunks >= 32) {
        if (!dropping) {
          dropping = true
          worker.postMessage({ type: 'reset' })
          liveStatus.value = t('sstv.status.backlogDropped')
        }
        return
      }
      dropping = false
      queuedChunks++
      worker.postMessage(
        {
          type: 'pcm',
          samples: samplesBuffer,
          sampleRate: rate,
          generation,
          sampleOffset
        },
        [samplesBuffer]
      )
    }
    unsubscribeStatus =
      inputSource.value === 'fmo'
        ? getPlatform().audio.onStatus((status) => {
            if (status === 'reconnecting' || status === 'disconnected' || status === 'error') {
              worker.postMessage({ type: 'reset' })
              liveStatus.value = t('sstv.status.reconnecting')
            } else if (status === 'connected') liveStatus.value = t('sstv.status.waitingSignal')
          })
        : null
    const unsubscribe =
      inputSource.value === 'fmo'
        ? await getPlatform().audio.onPcmChunk((chunk) => {
            if (run !== liveGeneration) return
            if (queuedChunks >= 32) {
              postPcmChunk(
                new ArrayBuffer(0),
                chunk.sampleRate,
                chunk.generation,
                chunk.sampleOffset
              )
              return
            }
            const samplesBuffer = chunk.samples.slice().buffer
            postPcmChunk(samplesBuffer, chunk.sampleRate, chunk.generation, chunk.sampleOffset)
          })
        : await startMicrophoneCapture((samples, sampleRate, generation = 1, sampleOffset) => {
            if (run !== liveGeneration) return
            if (queuedChunks >= 32) {
              postPcmChunk(
                new ArrayBuffer(0),
                sampleRate,
                generation,
                sampleOffset ?? microphoneOffset
              )
              return
            }
            const pcm = new Int16Array(samples.length)
            for (let i = 0; i < samples.length; i++)
              pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767
            postPcmChunk(pcm.buffer, sampleRate, generation, sampleOffset ?? microphoneOffset)
            // Browser capture supplies the authoritative offset; native capture
            // already includes sampleOffset in its event payload.
          })
    if (run !== liveGeneration) {
      await unsubscribe()
      return
    }
    unsubscribePcm = unsubscribe
    if (inputSource.value === 'fmo' && !audioStore.isPlaying) {
      const audioStart = audioStore.startAudio(
        settingsStore.fmoAddress,
        settingsStore.protocol,
        true
      )
      ownedAudioStart = audioStart
      await audioStart
      if (run !== liveGeneration) return
      if (!audioStore.isPlaying) throw new Error(t('sstv.errors.fmoAudioStartFailed'))
    }
    liveActive.value = true
    liveStatus.value = t('sstv.status.waitingSignal')
  } catch (err) {
    if (run === liveGeneration) {
      await stopLive(t('sstv.status.notStarted'))
      error.value = err instanceof Error ? err.message : t('sstv.errors.subscribeFailed')
      if (inputSource.value === 'microphone') {
        inputSource.value = 'fmo'
      }
    }
  } finally {
    if (run === liveGeneration) liveStarting.value = false
  }
}

async function refreshMicrophones(requestPermission = false) {
  if (isNativeMicrophoneAvailable()) {
    try {
      const result = await NativeMicrophone.listDevices()
      microphoneDevices.value = result.devices || []
      if (microphoneDevices.value.length || !requestPermission) return
    } catch {
      // 原生权限尚未授予时，继续尝试 WebView 权限流程。
    }
  }
  if (!window.isSecureContext) {
    if (requestPermission) error.value = t('sstv.errors.micNeedHttps')
    return
  }
  if (!navigator.mediaDevices?.enumerateDevices) {
    if (requestPermission) error.value = t('sstv.errors.micUnsupported')
    return
  }
  try {
    if (requestPermission && navigator.mediaDevices.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((track) => track.stop())
      if (isNativeMicrophoneAvailable()) {
        try {
          const result = await NativeMicrophone.listDevices()
          microphoneDevices.value = result.devices || []
          if (microphoneDevices.value.length) return
        } catch {
          /* fall back to WebView enumeration */
        }
      }
    }
    microphoneDevices.value = (await navigator.mediaDevices.enumerateDevices()).filter(
      (device) => device.kind === 'audioinput'
    )
  } catch (err) {
    microphoneDevices.value = []
    if (requestPermission && err instanceof DOMException && err.name === 'NotAllowedError') {
      error.value = t('sstv.errors.micDenied')
    }
  }
}

async function handleMicrophoneChange() {
  if (!liveActive.value || liveStarting.value || liveStopping.value) return
  await stopLive(t('sstv.status.switchingMic'))
  if (inputSource.value === 'microphone') await toggleLive()
}

async function startMicrophoneCapture(
  onChunk: (
    samples: Float32Array,
    sampleRate: number,
    generation?: number,
    sampleOffset?: number
  ) => void
): Promise<() => Promise<void>> {
  microphoneOffset = 0
  try {
    nativeMicrophoneHandle = await NativeMicrophone.addListener('pcm', (payload) => {
      const binary = atob(payload.data)
      const pcm = new Int16Array(binary.length / 2)
      for (let i = 0; i < pcm.length; i++)
        pcm[i] = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8)
      const samples = new Float32Array(pcm.length)
      for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768
      onChunk(samples, payload.sampleRate, 1, Number(payload.sampleOffset ?? 0))
    })
    await NativeMicrophone.start({ deviceId: microphoneDeviceId.value || undefined })
    return async () => {
      await NativeMicrophone.stop()
      await nativeMicrophoneHandle?.remove()
      nativeMicrophoneHandle = null
    }
  } catch {
    if (nativeMicrophoneHandle) {
      await nativeMicrophoneHandle.remove()
      nativeMicrophoneHandle = null
    }
  }
  if (!window.isSecureContext) throw new Error(t('sstv.errors.micNeedHttps'))
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(t('sstv.errors.micUnsupported'))
  microphoneStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: microphoneDeviceId.value ? { exact: microphoneDeviceId.value } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    }
  })
  if (!microphoneStream.getAudioTracks().length) throw new Error(t('sstv.errors.micNoTrack'))
  try {
    await refreshMicrophones()
    microphoneContext = new AudioContext()
    if (microphoneContext.state === 'suspended') await microphoneContext.resume()
    microphoneSource = microphoneContext.createMediaStreamSource(microphoneStream)
    // SSTV tones are concentrated roughly between 1.1 and 2.3 kHz.  Filter
    // the browser microphone path before zero-crossing analysis so room noise,
    // handling noise and high-frequency hiss do not become false frequencies.
    microphoneHighpass = microphoneContext.createBiquadFilter()
    microphoneHighpass.type = 'highpass'
    microphoneHighpass.frequency.value = 700
    microphoneHighpass.Q.value = 0.7
    microphoneLowpass = microphoneContext.createBiquadFilter()
    microphoneLowpass.type = 'lowpass'
    microphoneLowpass.frequency.value = 3000
    microphoneLowpass.Q.value = 0.7
    microphoneProcessor = microphoneContext.createScriptProcessor(2048, 1, 1)
    microphoneSink = microphoneContext.createGain()
    microphoneSink.gain.value = 0
    microphoneGeneration = 1
    microphoneLastProcessTime = 0
    microphoneNoiseFloor = 0.004
    microphoneProcessor.onaudioprocess = (event) => {
      const context = microphoneContext
      if (!context) return
      const now = performance.now()
      const expectedMs = (event.inputBuffer.length / context.sampleRate) * 1000
      // ScriptProcessor runs on the main thread. If it is blocked long enough
      // to miss an audio callback, the next block is not contiguous in time.
      // Force a new generation instead of pretending the samples are adjacent.
      if (microphoneLastProcessTime && now - microphoneLastProcessTime > expectedMs * 2.5) {
        microphoneGeneration++
        microphoneOffset = 0
      }
      microphoneLastProcessTime = now
      const input = event.inputBuffer.getChannelData(0)
      let energy = 0
      for (let i = 0; i < input.length; i++) energy += input[i] * input[i]
      const rms = Math.sqrt(energy / Math.max(1, input.length))
      // Learn the quiet-room floor slowly. Suppress only clearly quieter
      // blocks; valid SSTV tones are normally well above this level.
      if (rms < microphoneNoiseFloor * 1.8) {
        microphoneNoiseFloor = microphoneNoiseFloor * 0.98 + rms * 0.02
      } else {
        microphoneNoiseFloor =
          microphoneNoiseFloor * 0.999 + Math.min(rms, microphoneNoiseFloor * 2) * 0.001
      }
      const gated = new Float32Array(input)
      if (rms < Math.max(0.006, microphoneNoiseFloor * 1.35)) gated.fill(0)
      onChunk(gated, context.sampleRate, microphoneGeneration, microphoneOffset)
      microphoneOffset += event.inputBuffer.length
    }
    microphoneSource.connect(microphoneHighpass)
    microphoneHighpass.connect(microphoneLowpass)
    microphoneLowpass.connect(microphoneProcessor)
    microphoneProcessor.connect(microphoneSink)
    microphoneSink.connect(microphoneContext.destination)
    microphoneOffset = 0
    return async () => stopMicrophoneCapture()
  } catch (err) {
    await stopMicrophoneCapture()
    if (err instanceof DOMException && err.name === 'NotReadableError')
      throw new Error(t('sstv.errors.micBusy'))
    throw err
  }
}

async function stopMicrophoneCapture() {
  if (microphoneProcessor) microphoneProcessor.onaudioprocess = null
  microphoneProcessor?.disconnect()
  microphoneSource?.disconnect()
  microphoneSink?.disconnect()
  microphoneHighpass?.disconnect()
  microphoneLowpass?.disconnect()
  microphoneStream?.getTracks().forEach((track) => track.stop())
  if (microphoneContext && microphoneContext.state !== 'closed') await microphoneContext.close()
  microphoneProcessor = null
  microphoneSource = null
  microphoneSink = null
  microphoneHighpass = null
  microphoneLowpass = null
  microphoneStream = null
  microphoneContext = null
}

function historyName(item: SstvHistoryEntry) {
  return item.displayName || SSTV_MODES[item.mode].name
}

function toggleAllHistory() {
  selectedHistoryIds.value = allHistorySelected.value
    ? []
    : history.value.flatMap((item) => (item.id === undefined ? [] : [item.id]))
  if (!selectedHistoryIds.value.length) renameIds.value = []
}

function toggleHistorySelection(item: SstvHistoryEntry) {
  if (item.id === undefined) return
  selectedHistoryIds.value = selectedHistoryIds.value.includes(item.id)
    ? selectedHistoryIds.value.filter((id) => id !== item.id)
    : [...selectedHistoryIds.value, item.id]
  if (!selectedHistoryIds.value.length) renameIds.value = []
}

function enterHistorySelection() {
  historyManage.value = true
  renameIds.value = []
}

function handleHistoryClick(item: SstvHistoryEntry & { preview: string }) {
  if (historyManage.value) toggleHistorySelection(item)
  else {
    const openedFromMobile = showMobileHistory.value
    showHistory(item)
    if (openedFromMobile) {
      closeMobileHistory()
      void nextTick(() =>
        resultSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      )
    }
  }
}

function clearHistorySelection() {
  selectedHistoryIds.value = []
  historyManage.value = false
  renameIds.value = []
}

async function openMobileHistory() {
  showMobileHistory.value = true
  await nextTick()
  mobileHistorySheet.value?.querySelector<HTMLButtonElement>('.mobile-close-button')?.focus()
}

function closeMobileHistory() {
  showMobileHistory.value = false
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && showMobileHistory.value) {
    event.preventDefault()
    closeMobileHistory()
  }
}

function renameHistory(item: SstvHistoryEntry) {
  if (item.id === undefined) return
  renameIds.value = [item.id]
  renameValue.value = historyName(item)
}

async function removeHistory(item: SstvHistoryEntry) {
  if (item.id !== undefined) await removeHistoryIds([item.id])
}

function beginRenameSelected() {
  renameIds.value = [...selectedHistoryIds.value]
  const item = history.value.find((entry) => entry.id === renameIds.value[0])
  renameValue.value = renameIds.value.length === 1 && item ? historyName(item) : ''
}

async function applyRename() {
  const name = renameValue.value.trim()
  if (!name || !renameIds.value.length || historyBusy.value) return
  const selected = history.value
    .filter((item) => item.id !== undefined && renameIds.value.includes(item.id))
    .sort((a, b) => a.createdAt - b.createdAt || (a.id ?? 0) - (b.id ?? 0))
  if (selected.length !== renameIds.value.length) {
    historyError.value = t('sstv.errors.recordsMissing')
    return
  }
  const width = Math.max(2, String(selected.length).length)
  const updates = selected.map((item, index) => ({
    id: item.id!,
    name: selected.length === 1 ? name : `${name} ${String(index + 1).padStart(width, '0')}`
  }))
  historyBusy.value = true
  try {
    await renameSstvHistories(updates)
    renameIds.value = []
    await refreshHistory()
  } catch (err) {
    historyError.value = err instanceof Error ? err.message : t('sstv.errors.renameFailed')
  } finally {
    historyBusy.value = false
  }
}

async function removeSelectedHistory() {
  await removeHistoryIds([...selectedHistoryIds.value])
}

async function clearAllHistory() {
  if (historyBusy.value || !history.value.length) return
  if (
    !(await confirmDialog.show(t('sstv.dialogs.confirmClearAll', { count: history.value.length })))
  )
    return
  historyBusy.value = true
  try {
    await deleteSstvHistories(
      history.value.flatMap((item) => (item.id === undefined ? [] : [item.id]))
    )
    clearHistorySelection()
    await refreshHistory()
  } catch (err) {
    historyError.value = err instanceof Error ? err.message : t('sstv.errors.clearHistoryFailed')
  } finally {
    historyBusy.value = false
  }
}

async function removeHistoryIds(ids: number[]) {
  if (!ids.length || historyBusy.value) return
  if (!(await confirmDialog.show(t('sstv.dialogs.confirmDeleteSelected', { count: ids.length }))))
    return
  historyBusy.value = true
  try {
    await deleteSstvHistories(ids)
    selectedHistoryIds.value = []
    renameIds.value = []
    historyManage.value = false
    await refreshHistory()
  } catch (err) {
    historyError.value = err instanceof Error ? err.message : t('sstv.errors.deleteHistoryFailed')
  } finally {
    historyBusy.value = false
  }
}

async function downloadSelectedHistory() {
  const selected = history.value.filter(
    (item) => item.id !== undefined && selectedHistoryIds.value.includes(item.id)
  )
  await downloadHistoryItems(selected)
}

async function downloadHistoryItems(selected: SstvHistoryEntry[]) {
  if (historyBusy.value) return
  if (!selected.length) return
  historyBusy.value = true
  try {
    const images = selected.map((item) => ({
      name: historyImageName(historyName(item), item.createdAt),
      image: item.image,
      createdAt: item.createdAt
    }))
    const blob = images.length === 1 ? images[0].image : await createSstvZip(images)
    const filename =
      images.length === 1 ? `${images[0].name}.png` : t('sstv.dialogs.historyZipName')
    const saved = await getPlatform().file.saveFile(
      filename,
      blob,
      images.length === 1 ? 'image/png' : 'application/zip'
    )
    historyError.value = ''
    if (saved.platform !== 'web')
      await confirmDialog.show({
        message: t('sstv.dialogs.savedTo', { path: saved.displayPath }),
        confirmText: t('sstv.dialogs.gotIt'),
        showCancel: false
      })
  } catch (err) {
    historyError.value = err instanceof Error ? err.message : t('sstv.errors.downloadFailed')
  } finally {
    historyBusy.value = false
  }
}

function showHistory(item: SstvHistoryEntry & { preview: string }) {
  livePreview.value = false
  liveCanvasVisible.value = false
  selectedHistoryId.value = item.id ?? null
  previewRenderId++
  revokePreviewObjectUrl()
  imageUrl.value = item.preview
  resultFileName.value = item.fileName
  result.value = {
    width: SSTV_MODES[item.mode].width,
    height: item.height,
    pixels: new Uint8ClampedArray(),
    mode: item.mode,
    detectedMode: null,
    startSeconds: item.startSeconds,
    frequencyOffsetHz: item.frequencyOffsetHz,
    sampleRate: item.sampleRate,
    decodedRows: item.decodedRows,
    warnings: item.warnings
  }
}

async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  livePreview.value = false
  liveCanvasVisible.value = false
  busy.value = true
  selectedHistoryId.value = null
  samples.value = new Float32Array()
  fileName.value = ''
  duration.value = 0
  error.value = ''
  previewRenderId++
  revokePreviewObjectUrl()
  imageUrl.value = ''
  result.value = null
  startInput.value = ''
  try {
    const wav = readPcmWav(await readBlobAsArrayBuffer(file))
    samples.value = wav.samples
    sampleRate.value = wav.sampleRate
    duration.value = wav.samples.length / wav.sampleRate
    fileName.value = file.name
    await decode()
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('sstv.errors.wavReadFailed')
  } finally {
    busy.value = false
    input.value = ''
  }
}

async function decode() {
  liveCanvasVisible.value = false
  selectedHistoryId.value = null
  busy.value = true
  error.value = ''
  previewRenderId++
  revokePreviewObjectUrl()
  imageUrl.value = ''
  result.value = null
  await new Promise((resolve) => setTimeout(resolve, 20))
  try {
    const startText = String(startInput.value ?? '').trim()
    const start = startText === '' ? undefined : Number(startText)
    const decoded = decodeSstv(samples.value, sampleRate.value, modeId.value, start)
    await displayAndSave(decoded, fileName.value)
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('sstv.errors.decodeFailed')
  } finally {
    busy.value = false
  }
}

function getPreviewCanvas(
  width: number,
  height: number
): {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
} {
  if (!previewCanvas) {
    previewCanvas = document.createElement('canvas')
    previewContext = previewCanvas.getContext('2d')
  }
  if (!previewContext) throw new Error(t('sstv.errors.canvasCreateFailed'))
  if (previewCanvas.width !== width || previewCanvas.height !== height) {
    previewCanvas.width = width
    previewCanvas.height = height
  }
  return { canvas: previewCanvas, context: previewContext }
}

function renderLivePreview(decoded: DecodedImage, sourceName: string) {
  selectedHistoryId.value = null
  const canvas = liveCanvasRef.value
  if (!canvas) throw new Error(t('sstv.errors.canvasCreateFailed'))
  const context = canvas.getContext('2d')
  if (!context) throw new Error(t('sstv.errors.canvasCreateFailed'))
  if (canvas.width !== decoded.width || canvas.height !== decoded.height) {
    canvas.width = decoded.width
    canvas.height = decoded.height
  }
  const image = context.createImageData(decoded.width, decoded.height)
  image.data.set(decoded.pixels)
  context.putImageData(image, 0, 0)
  liveCanvasVisible.value = true
  result.value = decoded
  resultFileName.value = sourceName
}

async function displayPreview(decoded: DecodedImage, sourceName: string): Promise<Blob> {
  selectedHistoryId.value = null
  const renderId = ++previewRenderId
  const { canvas, context } = getPreviewCanvas(decoded.width, decoded.height)
  const image = context.createImageData(decoded.width, decoded.height)
  image.data.set(decoded.pixels)
  context.putImageData(image, 0, 0)
  result.value = decoded
  resultFileName.value = sourceName
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error(t('sstv.errors.pngGenerateFailed')))),
      'image/png'
    )
  )
  if (mounted && renderId === previewRenderId) {
    const nextUrl = URL.createObjectURL(blob)
    revokePreviewObjectUrl()
    previewObjectUrl = nextUrl
    liveCanvasVisible.value = false
    imageUrl.value = nextUrl
  }
  return blob
}

async function displayAndSave(decoded: DecodedImage, sourceName: string) {
  try {
    const blob = await displayPreview(decoded, sourceName)
    livePreview.value = false
    try {
      await saveSstvHistory({
        createdAt: Date.now(),
        fileName: sourceName,
        mode: decoded.mode,
        image: blob,
        decodedRows: decoded.decodedRows,
        height: decoded.height,
        startSeconds: decoded.startSeconds,
        frequencyOffsetHz: decoded.frequencyOffsetHz,
        sampleRate: decoded.sampleRate,
        warnings: decoded.warnings
      })
      await refreshHistory()
    } catch (err) {
      historyError.value = t('sstv.errors.unsavedResult', {
        reason: err instanceof Error ? err.message : t('sstv.errors.saveFailed')
      })
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('sstv.errors.decodeFailed')
  }
}

function clearResult() {
  livePreview.value = false
  liveCanvasVisible.value = false
  selectedHistoryId.value = null
  previewRenderId++
  revokePreviewObjectUrl()
  imageUrl.value = ''
  result.value = null
  resultFileName.value = ''
}

async function downloadImage() {
  if ((!imageUrl.value && !liveCanvasVisible.value) || exportBusy.value) return
  exportBusy.value = true
  try {
    let blob: Blob
    if (liveCanvasVisible.value && liveCanvasRef.value) {
      blob = await new Promise<Blob>((resolve, reject) =>
        liveCanvasRef.value!.toBlob(
          (value) =>
            value ? resolve(value) : reject(new Error(t('sstv.errors.pngGenerateFailed'))),
          'image/png'
        )
      )
    } else {
      const response = await fetch(imageUrl.value)
      if (!response.ok) throw new Error(t('sstv.errors.readImageFailed'))
      blob = await response.blob()
    }
    const baseName = currentHistory.value
      ? historyName(currentHistory.value)
      : resultFileName.value.replace(/\.wav$/i, '')
    const filename = `${historyImageName(baseName, currentHistory.value?.createdAt ?? Date.now())}-${result.value?.mode ?? 'sstv'}.png`
    const saved = await getPlatform().file.saveFile(filename, blob, 'image/png')
    error.value = ''
    if (saved.platform !== 'web')
      await confirmDialog.show({
        message: t('sstv.dialogs.savedTo', { path: saved.displayPath }),
        confirmText: t('sstv.dialogs.gotIt'),
        showCancel: false
      })
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('sstv.errors.exportFailed')
  } finally {
    exportBusy.value = false
  }
}
</script>

<style scoped>
.sstv-view {
  height: 100%;
  padding: 1.5rem;
  overflow-y: auto;
}

.sstv-layout {
  display: block;
  max-width: 1180px;
  margin: 0 auto;
}

.card {
  padding: 1rem 1.25rem;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 12px;
}

.card-title {
  color: var(--text-primary);
  font-size: 0.95rem;
  font-weight: 600;
}

.setting-hint,
.file-info {
  margin: 0.3rem 0 0;
  color: var(--text-tertiary);
  font-size: 0.8rem;
  line-height: 1.5;
}

.file-info {
  overflow-wrap: anywhere;
}

.workspace-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.actions,
.result-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.file-input {
  display: none;
}

.btn-primary,
.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.5rem;
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  border-radius: 4px;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease,
    opacity 0.2s ease;
  -webkit-tap-highlight-color: var(--tap-highlight-color);
}

.btn-primary {
  color: var(--text-white);
  background: var(--color-primary);
  border: 0;
}

.btn-secondary {
  color: var(--text-secondary);
  background: var(--bg-container);
  border: 1px solid var(--border-primary);
}

.btn-primary:disabled,
.btn-secondary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.mobile-history-button {
  display: none;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}

.mobile-history-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.2rem;
  padding: 0 0.3rem;
  color: var(--color-primary);
  font-size: 0.7rem;
  line-height: 1;
  background: rgba(13, 110, 253, 0.11);
  border-radius: 999px;
}

.advanced {
  margin-top: 1rem;
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.advanced summary {
  cursor: pointer;
  border-radius: 4px;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;
}

.advanced summary:focus-visible {
  outline: 2px solid rgba(13, 110, 253, 0.35);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .advanced summary:hover {
    color: var(--color-primary);
  }
}

.diagnostics {
  margin-top: 0.75rem;
  padding: 0.75rem;
  color: var(--text-secondary);
  background: var(--bg-container);
  border: 1px solid var(--border-light);
  border-radius: 6px;
}

.diagnostics-title {
  margin-bottom: 0.45rem;
  color: var(--text-primary);
  font-size: 0.8rem;
  font-weight: 600;
}

.diagnostics-grid {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.35rem 1rem;
  font-size: 0.8rem;
}

.diagnostics-grid strong {
  color: var(--text-primary);
  font-weight: 500;
}

.diagnostics-warnings {
  margin-top: 0.75rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--border-light);
}

.diagnostics-summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0 0;
}

.setting-label {
  color: var(--text-primary);
  font-size: 0.875rem;
}

.field {
  width: 130px;
  padding: 0.45rem 0.6rem;
  color: var(--text-primary);
  background: var(--bg-container);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  accent-color: var(--color-primary);
  transition:
    border-color 0.2s ease,
    outline-color 0.2s ease;
}

.field.offset {
  text-align: center;
}

.field select,
select.field {
  text-align: center;
  text-align-last: center;
}

select.field option {
  color: var(--text-primary);
  background: var(--bg-container);
}

select.field {
  cursor: pointer;
}

select.field:focus {
  outline: none;
}

.field:not(select):focus {
  outline: 2px solid rgba(13, 110, 253, 0.35);
  outline-offset: 1px;
  border-color: var(--color-primary);
}

select.field:focus-visible {
  outline: 2px solid rgba(13, 110, 253, 0.35);
  outline-offset: 1px;
  border-color: var(--color-primary);
}

.error {
  color: var(--color-danger);
  font-size: 0.85rem;
}

.result-section {
  margin-top: 1rem;
}

.result-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.result-status {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
  font-size: 0.85rem;
  line-height: 1.5;
}

.result-rename {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  margin-top: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.rename-input {
  flex: 1 1 160px;
  min-width: 0;
}

.result-info {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  margin-top: 0.5rem;
  color: var(--text-tertiary);
  font-size: 0.8rem;
}

.image-wrap {
  position: relative;
  width: 100%;
  margin: 0 auto;
  overflow: hidden;
  background: var(--bg-container);
  border: 1px solid var(--border-light);
  border-radius: 6px;
}

.image-wrap::before {
  display: block;
  padding-top: 75%;
  content: '';
}

.image-wrap img,
.image-wrap .live-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.image-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  font-size: 0.85rem;
}

.active-history-label {
  position: absolute;
  top: 0.65rem;
  left: 0.65rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  max-width: calc(100% - 1.3rem);
  padding: 0.35rem 0.55rem;
  color: var(--text-secondary);
  font-size: 0.68rem;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 5px;
  backdrop-filter: blur(8px);
}

.active-history-label strong {
  overflow: hidden;
  color: var(--text-primary);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reparse {
  margin-top: 0.75rem;
}

.history-sidebar {
  display: none;
  min-width: 0;
}

.mobile-history-overlay {
  position: fixed;
  z-index: 1050;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  box-sizing: border-box;
  padding-top: calc(0.5rem + var(--safe-inset-top, env(safe-area-inset-top, 0px)));
  background: rgba(0, 0, 0, 0.42);
}

.mobile-history-sheet {
  width: 100%;
  height: calc(100vh - var(--safe-inset-top, env(safe-area-inset-top, 0px)) - 0.5rem);
  overflow: hidden;
  background: var(--bg-card);
  border-radius: 16px 16px 0 0;
  box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.18);
}

.mobile-history-enter-active,
.mobile-history-leave-active {
  transition: opacity 0.2s ease;
}

.mobile-history-enter-active .mobile-history-sheet,
.mobile-history-leave-active .mobile-history-sheet {
  transition: transform 0.24s cubic-bezier(0.2, 0.75, 0.25, 1);
}

.mobile-history-enter-from,
.mobile-history-leave-to {
  opacity: 0;
}

.mobile-history-enter-from .mobile-history-sheet,
.mobile-history-leave-to .mobile-history-sheet {
  transform: translateY(100%);
}

@media (hover: hover) and (pointer: fine) {
  .btn-primary:hover:not(:disabled) {
    background: var(--color-primary-hover);
  }

  .btn-secondary:hover:not(:disabled) {
    background: var(--bg-table-hover);
    border-color: var(--color-primary);
    color: var(--text-primary);
  }
}

.btn-primary:active:not(:disabled),
.btn-secondary:active:not(:disabled) {
  opacity: 0.85;
}

@media (min-width: 960px) {
  .sstv-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 350px;
    gap: 1rem;
    align-items: start;
  }

  .history-sidebar {
    position: sticky;
    top: 0;
    display: block;
    height: calc(100dvh - 9rem);
    min-height: 30rem;
    max-height: 52rem;
  }
}

@media (max-width: 959px) {
  .mobile-history-button {
    display: inline-flex;
  }
}

@media (max-width: 760px) {
  .sstv-view {
    padding: 0.75rem;
  }

  .card {
    padding: 0.85rem;
  }

  .workspace-header {
    flex-wrap: wrap;
  }

  .actions {
    width: 100%;
  }

  .actions .btn-secondary {
    flex: 1 1 auto;
    padding-inline: 0.7rem;
  }

  .field {
    width: 110px;
  }

  .setting-row {
    align-items: flex-start;
  }

  .result-actions {
    width: 100%;
  }

  .result-actions .btn-secondary {
    flex: 1 1 auto;
  }
}

@media (min-width: 600px) and (max-width: 959px) {
  .mobile-history-overlay {
    padding-right: 1rem;
    padding-bottom: 1rem;
    padding-left: 1rem;
  }

  .mobile-history-sheet {
    max-width: 640px;
    height: min(88dvh, 820px);
    border-radius: 16px;
  }
}
</style>
