<template>
  <div class="dashboard-view">
    <div v-if="unsupported" class="dashboard-unsupported">
      <slot name="unsupported-icon" />
      <h3 v-if="unsupportedTitle">{{ unsupportedTitle }}</h3>
      <p v-if="unsupportedHint">{{ unsupportedHint }}</p>
      <button
        v-if="unsupportedActionText"
        type="button"
        class="btn-primary"
        @click="emit('unsupported-action')"
      >
        {{ unsupportedActionText }}
      </button>
    </div>
    <slot v-else />
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    unsupported?: boolean
    unsupportedTitle?: string
    unsupportedHint?: string
    unsupportedActionText?: string
  }>(),
  {
    unsupported: false,
    unsupportedTitle: '',
    unsupportedHint: '',
    unsupportedActionText: ''
  }
)

const emit = defineEmits<{
  (e: 'unsupported-action'): void
}>()
</script>

<style scoped>
.dashboard-view {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 0;
  width: 100%;
  --dashboard-card-bg-soft: var(--alpha-neutral-12);
  --dashboard-card-bg-subtle: var(--alpha-neutral-12);
  --dashboard-card-bg-hover: var(--alpha-black-10);
  --dashboard-action-bg: var(--bg-card);
  --dashboard-self-speaking-bg: var(--alpha-success-08);
  --dashboard-speaking-shadow: var(--alpha-success-25);
}

@supports (color: color-mix(in srgb, red 50%, transparent)) {
  .dashboard-view {
    --dashboard-card-bg-soft: color-mix(in srgb, var(--text-primary) 5%, transparent);
    --dashboard-card-bg-subtle: color-mix(in srgb, var(--text-primary) 3%, transparent);
    --dashboard-card-bg-hover: color-mix(in srgb, var(--text-primary) 7%, transparent);
    --dashboard-action-bg: color-mix(in srgb, var(--bg-card) 88%, transparent);
    --dashboard-self-speaking-bg: color-mix(in srgb, var(--color-speaking) 10%, transparent);
    --dashboard-speaking-shadow: color-mix(in srgb, var(--color-speaking) 32%, transparent);
  }
}

.dashboard-unsupported {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2rem;
  text-align: center;
  color: var(--text-secondary);
}

.dashboard-unsupported h3 {
  margin: 0;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.dashboard-unsupported p {
  margin: 0;
  max-width: 380px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.btn-primary {
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  background: var(--color-primary);
  color: var(--text-white);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .btn-primary:hover {
    background: var(--color-primary-hover);
    color: var(--text-white);
  }
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

@media (max-width: 760px) {
  .dashboard-view {
    height: auto;
    margin-top: 0.5rem;
  }
}
</style>
