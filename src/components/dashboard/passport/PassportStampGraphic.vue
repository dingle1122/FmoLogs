<template>
  <span
    class="stamp-graphic"
    :class="[
      `is-${variant}`,
      {
        'has-saucer': Boolean(imageUrl)
      }
    ]"
  >
    <img
      v-if="imageUrl"
      class="stamp-graphic-img"
      :src="imageUrl"
      :alt="alt"
      :loading="lazy ? 'lazy' : undefined"
      decoding="async"
      @error="emit('image-error')"
    />
    <svg v-else class="stamp-graphic-svg" viewBox="0 0 100 100" aria-hidden="true">
      <component :is="shape.tag" v-for="(shape, sIdx) in shapes" :key="sIdx" v-bind="shape.attrs" />
      <text v-if="svgLayout.count" class="stamp-svg-count" v-bind="svgLayout.countAttrs">
        {{ svgLayout.count }}
      </text>
      <text v-if="svgLayout.call" class="stamp-svg-call" v-bind="svgLayout.callAttrs">
        {{ svgLayout.call }}
      </text>
      <text v-if="svgLayout.date" class="stamp-svg-date" v-bind="svgLayout.dateAttrs">
        {{ svgLayout.date }}
      </text>
    </svg>
  </span>
</template>

<script setup lang="ts">
import type { PassportStampSvgShape, PassportStampSvgTextLayout } from '@/utils/passportStampIcons'

withDefaults(
  defineProps<{
    imageUrl?: string | null
    shapes: PassportStampSvgShape[]
    svgLayout: PassportStampSvgTextLayout
    variant?: 'badge' | 'card' | 'preview'
    alt?: string
    lazy?: boolean
  }>(),
  {
    imageUrl: null,
    variant: 'card',
    alt: '',
    lazy: false
  }
)

const emit = defineEmits<{
  (e: 'image-error'): void
}>()
</script>

<style scoped>
.stamp-graphic {
  --stamp-saucer-bg: #0f1720;
  --stamp-saucer-shadow: 0 3px 12px rgba(0, 0, 0, 0.24);
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

.stamp-graphic.has-saucer::before {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 90%;
  height: 90%;
  border-radius: 999px;
  background: var(--stamp-saucer-bg);
  box-shadow: var(--stamp-saucer-shadow);
  content: '';
  transform: translate(-50%, -50%);
  z-index: 0;
}

.stamp-graphic.is-preview.has-saucer::before {
  box-shadow: none;
}

.stamp-graphic-img {
  position: relative;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  user-select: none;
  z-index: 1;
}

.stamp-graphic-svg {
  position: relative;
  width: 92%;
  height: 92%;
  color: #ff7a1a;
  z-index: 1;
}

.stamp-graphic.is-card .stamp-graphic-svg {
  width: 90%;
  height: 90%;
}

.stamp-graphic.is-preview .stamp-graphic-svg {
  filter: drop-shadow(0 6px 14px rgba(255, 122, 26, 0.2));
}

.stamp-svg-count,
.stamp-svg-call,
.stamp-svg-date {
  fill: currentColor;
  stroke: none;
  font-family: var(--font-mono);
  letter-spacing: 0;
  pointer-events: none;
  user-select: none;
}

.stamp-svg-count,
.stamp-svg-call {
  font-size: 13.5px;
  font-weight: 700;
}

.stamp-svg-date {
  font-size: 9px;
  font-weight: 600;
}

@media (prefers-color-scheme: dark) {
  .stamp-graphic {
    --stamp-saucer-bg: #121c27;
    --stamp-saucer-shadow: 0 3px 14px rgba(0, 0, 0, 0.5);
  }
}
</style>
