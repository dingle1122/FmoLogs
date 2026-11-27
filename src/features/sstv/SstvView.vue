<template>
  <div class="sstv-view">
    <div class="view-header">
      <h2 class="page-title">{{ t('sstv.title') }}</h2>
      <div class="source-tabs">
        <button
          type="button"
          class="fmo-btn fmo-btn-sm tab-btn"
          :class="{ 'fmo-btn-primary': activeSource === 'fmo' }"
          @click="switchSource('fmo')"
        >
          {{ t('sstv.sourceFmo') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-sm tab-btn"
          :class="{ 'fmo-btn-primary': activeSource === 'microphone' }"
          @click="switchSource('microphone')"
        >
          {{ t('sstv.sourceMicrophone') }}
        </button>
        <button
          type="button"
          class="fmo-btn fmo-btn-sm tab-btn"
          :class="{ 'fmo-btn-primary': activeSource === 'file' }"
          @click="switchSource('file')"
        >
          {{ t('sstv.sourceFile') }}
        </button>
      </div>
    </div>

    <div class="decoder-card fmo-card">
      <div class="controls-row">
        <template v-if="activeSource === 'file'">
          <input type="file" accept="audio/*,.wav" @change="onFileSelected" />
        </template>
        <template v-else>
          <button type="button" class="fmo-btn fmo-btn-primary" @click="toggleLiveDecode">
            {{ liveRunning ? t('common.actions.close') : t('common.actions.confirm') }}
          </button>
          <span class="status-text">{{ statusText }}</span>
        </template>
      </div>

      <div class="canvas-wrap">
        <canvas ref="canvasRef" width="320" height="256" class="sstv-canvas"></canvas>
      </div>
    </div>

    <div class="history-card fmo-card">
      <div class="history-head">
        <h3 class="section-title">{{ t('sstv.history') }} ({{ historyItems.length }})</h3>
        <div v-if="historyItems.length > 0" class="history-btns">
          <button type="button" class="fmo-btn fmo-btn-sm" @click="exportAllZip">
            {{ t('common.actions.export') }} ZIP
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm fmo-btn-danger ml-btn"
            @click="handleClearHistory"
          >
            {{ t('common.actions.clear') }}
          </button>
        </div>
      </div>

      <div v-if="historyItems.length === 0" class="empty-tip">{{ t('common.status.empty') }}</div>
      <div v-else class="history-grid">
        <div v-for="item in historyItems" :key="item.id" class="history-tile">
          <img :src="historyUrls[item.id!]" :alt="item.fileName" class="history-img" />
          <div class="history-meta">
            <span>{{ item.mode }}</span>
            <button
              type="button"
              class="fmo-btn fmo-btn-sm fmo-btn-danger"
              @click="handleDeleteItem(item.id!)"
            >
              &times;
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import { getPlatform } from '@/platform'
import { useAudioPlayer } from '@/features/realtime/useAudioPlayer'
import { decodeSstv } from './core/imageDecoder'
import { readPcmWav } from './core/wavReader'
import {
  clearSstvHistory,
  deleteSstvHistory,
  listSstvHistory,
  saveSstvHistory,
  type SstvHistoryEntry
} from './services/sstvHistory'
import { createSstvZip } from './services/sstvZip'
import { useConfirm, useToast } from '@/ui/primitives'

const bridge = useBridge()
const toast = useToast()
const { confirm } = useConfirm()
const { subscribePcm } = useAudioPlayer()

const activeSource = ref<'fmo' | 'microphone' | 'file'>('fmo')
const liveRunning = ref(false)
const statusText = ref('')
const canvasRef = ref<HTMLCanvasElement | null>(null)
const historyItems = ref<SstvHistoryEntry[]>([])
const historyUrls = reactive<Record<number, string>>({})

let worker: Worker | null = null
let stopPcmUnsub: (() => Promise<void>) | null = null

function revokeHistoryUrls() {
  for (const key of Object.keys(historyUrls)) {
    URL.revokeObjectURL(historyUrls[Number(key)])
    delete historyUrls[Number(key)]
  }
}

async function loadHistory() {
  revokeHistoryUrls()
  historyItems.value = await listSstvHistory()
  for (const item of historyItems.value) {
    if (item.id !== undefined) {
      historyUrls[item.id] = URL.createObjectURL(item.image)
    }
  }
}

function drawRgbaToCanvas(width: number, height: number, rgba: Uint8ClampedArray) {
  const canvas = canvasRef.value
  if (!canvas) return
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height)
  ctx.putImageData(imgData, 0, 0)
}

async function saveCanvasToHistory(
  fileName: string,
  mode: SstvHistoryEntry['mode'],
  decodedRows: number,
  height: number,
  startSeconds: number,
  frequencyOffsetHz: number,
  warnings: string[]
) {
  const canvas = canvasRef.value
  if (!canvas) return
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return
  await saveSstvHistory({
    createdAt: Date.now(),
    fileName,
    mode,
    image: blob,
    decodedRows,
    height,
    startSeconds,
    frequencyOffsetHz,
    warnings
  })
  await loadHistory()
}

async function onFileSelected(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const buffer = await file.arrayBuffer()
    const wav = readPcmWav(buffer)
    const result = decodeSstv(wav.samples, wav.sampleRate, 'auto')
    drawRgbaToCanvas(result.width, result.height, result.pixels)
    await saveCanvasToHistory(
      file.name,
      result.mode,
      result.decodedRows,
      result.height,
      result.startSeconds,
      result.frequencyOffsetHz,
      result.warnings
    )
    toast.success(result.mode)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

function stopLiveDecode() {
  liveRunning.value = false
  statusText.value = ''
  if (stopPcmUnsub) {
    const fn = stopPcmUnsub
    stopPcmUnsub = null
    void fn().catch(() => {})
  }
  void getPlatform()
    .microphone.stop()
    .catch(() => {})
  if (worker) {
    worker.postMessage({ type: 'stop' })
    worker.terminate()
    worker = null
  }
}

function switchSource(next: 'fmo' | 'microphone' | 'file') {
  stopLiveDecode()
  activeSource.value = next
}

async function toggleLiveDecode() {
  if (liveRunning.value) {
    stopLiveDecode()
    return
  }

  let sampleOffset = 0
  const generation = Date.now()

  worker = new Worker(new URL('./workers/sstvRealtime.worker.ts', import.meta.url), {
    type: 'module'
  })
  worker.onmessage = (ev: MessageEvent<any>) => {
    const msg = ev.data
    if ((msg?.type === 'preview' || msg?.type === 'result') && msg.result) {
      const r = msg.result
      statusText.value = `${r.mode} (${r.decodedRows}/${r.height})`
      if (r.pixels) {
        drawRgbaToCanvas(r.width, r.height, new Uint8ClampedArray(r.pixels))
      }
      if (msg.type === 'result' && r.mode) {
        void saveCanvasToHistory(
          `sstv-${Date.now()}.png`,
          r.mode,
          r.decodedRows ?? r.height,
          r.height,
          r.startSeconds ?? 0,
          r.frequencyOffsetHz ?? 0,
          r.warnings ?? []
        )
      }
    }
  }

  liveRunning.value = true
  statusText.value = 'listening'

  const pushPcm16 = (samples: Int16Array, sampleRate: number) => {
    if (!worker) return
    const copy = new Int16Array(samples)
    worker.postMessage(
      {
        type: 'pcm',
        samples: copy.buffer,
        sampleRate,
        generation,
        sampleOffset
      },
      [copy.buffer]
    )
    sampleOffset += copy.length
  }

  if (activeSource.value === 'fmo') {
    stopPcmUnsub = await subscribePcm((chunk) => {
      pushPcm16(chunk.samples, chunk.sampleRate)
    })
  } else {
    try {
      const mic = getPlatform().microphone
      stopPcmUnsub = await mic.onPcm((chunk) => {
        pushPcm16(chunk.samples, chunk.sampleRate)
      })
      await mic.start()
    } catch (err) {
      stopLiveDecode()
      toast.error(err instanceof Error ? err.message : String(err))
    }
  }
}

async function handleDeleteItem(id: number) {
  await deleteSstvHistory(id)
  await loadHistory()
}

async function handleClearHistory() {
  const ok = await confirm({
    title: t('common.actions.clear'),
    message: t('sstv.history'),
    danger: true
  })
  if (!ok) return
  await clearSstvHistory()
  await loadHistory()
}

async function exportAllZip() {
  const zipBlob = await createSstvZip(
    historyItems.value.map((item) => ({
      name: item.displayName || item.fileName || `sstv-${item.id}`,
      image: item.image,
      createdAt: item.createdAt
    }))
  )
  const bytes = new Uint8Array(await zipBlob.arrayBuffer())
  await bridge.engine.hooks.saveFile(`sstv-${Date.now()}.zip`, bytes, 'application/zip')
  toast.success(t('common.actions.export'))
}

onMounted(() => {
  void loadHistory()
})

onUnmounted(() => {
  stopLiveDecode()
  revokeHistoryUrls()
})
</script>

<style scoped>
.view-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.page-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.source-tabs {
  display: flex;
  flex-wrap: wrap;
}

.tab-btn {
  margin-left: 6px;
}

.decoder-card,
.history-card {
  padding: 16px;
  margin-bottom: 14px;
}

.controls-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.status-text {
  margin-left: 12px;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.canvas-wrap {
  display: flex;
  justify-content: center;
  background: var(--theme-surface-subtle);
  border-radius: 8px;
  padding: 10px;
}

.sstv-canvas {
  max-width: 100%;
  height: auto;
  border-radius: 4px;
  background: #000;
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.section-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.ml-btn {
  margin-left: 8px;
}

.empty-tip {
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

.history-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6px;
}

.history-tile {
  width: 180px;
  margin: 6px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
}

.history-img {
  width: 100%;
  height: auto;
  display: block;
  border-radius: 4px;
}

.history-meta {
  margin-top: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
}
</style>
