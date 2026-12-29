<template>
  <component
    :is="tag"
    class="watermark-card"
    :class="cardClass"
    :type="tag === 'button' ? type : undefined"
    :disabled="tag === 'button' ? disabled : undefined"
    :title="title || undefined"
    :aria-label="ariaLabel || undefined"
    :role="role || undefined"
    :tabindex="tabindex"
    @click="emit('click', $event)"
    @keydown="emit('keydown', $event)"
  >
    <slot name="top-bar" />
    <slot name="watermark" />
    <slot />
  </component>
</template>

<script setup lang="ts">
type CardClassValue = string | string[] | Record<string, boolean>

withDefaults(
  defineProps<{
    tag?: 'div' | 'button'
    type?: 'button' | 'submit' | 'reset'
    cardClass?: CardClassValue
    disabled?: boolean
    title?: string
    ariaLabel?: string
    role?: string
    tabindex?: number | string
  }>(),
  {
    tag: 'div',
    type: 'button',
    cardClass: undefined,
    disabled: false,
    title: '',
    ariaLabel: '',
    role: '',
    tabindex: undefined
  }
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
  (e: 'keydown', event: KeyboardEvent): void
}>()
</script>

<style scoped>
.watermark-card {
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
}
</style>
