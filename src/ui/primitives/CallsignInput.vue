<template>
  <input
    type="text"
    class="fmo-input callsign-input"
    :value="modelValue"
    :placeholder="placeholder"
    autocapitalize="characters"
    autocomplete="off"
    spellcheck="false"
    @input="handleInput"
  />
</template>

<script setup lang="ts">
defineProps<{
  modelValue: string
  placeholder?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

function handleInput(e: Event) {
  const val = (e.target as HTMLInputElement).value.toUpperCase()
  emit('update:modelValue', val)
}
</script>

<style scoped>
.callsign-input {
  font-family: 'IntelOneMono', ui-monospace, monospace;
  text-transform: uppercase;
}
</style>
