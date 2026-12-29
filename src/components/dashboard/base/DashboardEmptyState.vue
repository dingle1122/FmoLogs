<template>
  <div class="empty-state">
    <div class="empty-state-copy">
      <strong>{{ title }}</strong>
      <span v-if="description">{{ description }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description?: string
  }>(),
  {
    description: ''
  }
)
</script>

<style scoped>
.empty-state {
  display: grid;
  grid-column: 1 / -1;
  place-items: center;
  align-items: center;
  justify-items: center;
  min-height: 6.8rem;
  padding: 1.1rem;
  border: 1px dashed var(--border-light);
  border-radius: 8px;
  background: var(--dashboard-card-bg-subtle);
  color: var(--text-tertiary);
  text-align: center;
}

.empty-state-copy {
  min-width: 0;
}

.empty-state-copy strong,
.empty-state-copy span {
  display: block;
}

.empty-state-copy strong {
  color: var(--text-secondary);
  font-size: 0.96rem;
  font-weight: 500;
}

.empty-state-copy span {
  margin-top: 0.16rem;
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

@supports not (display: grid) {
  .empty-state {
    display: flex;
    flex: 1 1 100%;
    align-items: center;
    justify-content: center;
    margin: 0.225rem;
  }
}

@media (max-width: 520px) {
  .empty-state {
    min-height: 6.6rem;
  }
}
</style>
