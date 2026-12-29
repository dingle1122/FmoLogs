<template>
  <Teleport to="body">
    <Transition name="stamp-preview">
      <div
        v-if="callsign"
        class="stamp-preview-overlay"
        role="dialog"
        aria-modal="true"
        @click.self="emit('close')"
      >
        <div class="stamp-preview-dialog">
          <button
            type="button"
            class="stamp-preview-close"
            :aria-label="t('common.actions.close')"
            @click="emit('close')"
          >
            &times;
          </button>
          <div class="stamp-preview-stage">
            <PassportStampGraphic
              variant="preview"
              :image-url="imageUrl"
              :shapes="shapes"
              :svg-layout="svgLayout"
              :alt="callsign"
              @image-error="emit('image-error')"
            />
          </div>
          <strong class="stamp-preview-call">{{ displayCall }}</strong>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { t } from '@/i18n'
import type { PassportStampSvgShape, PassportStampSvgTextLayout } from '@/utils/passportStampIcons'
import PassportStampGraphic from './PassportStampGraphic.vue'

const props = defineProps<{
  callsign: string | null
  displayCall: string
  imageUrl: string | null
  shapes: PassportStampSvgShape[]
  svgLayout: PassportStampSvgTextLayout
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'image-error'): void
}>()

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.callsign) {
    emit('close')
  }
}

watch(
  () => props.callsign,
  (val, _prev, onCleanup) => {
    if (!val) return
    window.addEventListener('keydown', handleKeydown)
    onCleanup(() => {
      window.removeEventListener('keydown', handleKeydown)
    })
  }
)
</script>

<style scoped>
.stamp-preview-overlay {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  padding: 1.5rem;
  background: rgba(8, 12, 16, 0.74);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.stamp-preview-dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 17rem;
  max-width: 86vw;
  padding: 2rem 1.5rem 1.45rem;
  border: 1px solid var(--border-light);
  border-radius: 18px;
  background:
    radial-gradient(circle at 50% 38%, rgba(255, 122, 26, 0.12) 0%, transparent 62%), var(--bg-card);
  overflow: hidden;
}

.stamp-preview-close {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--alpha-neutral-08, rgba(128, 128, 128, 0.1));
  color: var(--text-tertiary);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    transform 0.15s ease;
}

@media (hover: hover) and (pointer: fine) {
  .stamp-preview-close:hover {
    background: var(--alpha-neutral-12);
    color: var(--text-primary);
    transform: scale(1.06);
  }
}

.stamp-preview-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 6.5rem;
  height: 6.5rem;
}

.stamp-preview-call {
  margin-top: 0.8rem;
  color: var(--text-primary);
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.15;
  text-align: center;
}

.stamp-preview-enter-active,
.stamp-preview-leave-active {
  transition: opacity 0.2s ease;
}

.stamp-preview-enter-active .stamp-preview-dialog,
.stamp-preview-leave-active .stamp-preview-dialog {
  transition:
    transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease;
}

.stamp-preview-enter-from,
.stamp-preview-leave-to {
  opacity: 0;
}

.stamp-preview-enter-from .stamp-preview-dialog,
.stamp-preview-leave-to .stamp-preview-dialog {
  opacity: 0;
  transform: scale(0.92) translateY(8px);
}
</style>
