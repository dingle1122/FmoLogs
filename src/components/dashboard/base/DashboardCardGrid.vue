<template>
  <div class="dashboard-card-grid" :class="gridClass">
    <slot v-if="empty" name="empty">
      <DashboardEmptyState :title="emptyTitle" :description="emptyDescription" />
    </slot>
    <slot v-else />
  </div>
</template>

<script setup lang="ts">
import DashboardEmptyState from './DashboardEmptyState.vue'

withDefaults(
  defineProps<{
    gridClass?: string
    empty?: boolean
    emptyTitle?: string
    emptyDescription?: string
  }>(),
  {
    gridClass: '',
    empty: false,
    emptyTitle: '',
    emptyDescription: ''
  }
)
</script>

<style scoped>
.dashboard-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.45rem;
  padding: 0.55rem 0.65rem;
  overflow: visible;
}

@supports not (display: grid) {
  .dashboard-card-grid {
    display: flex;
    flex-wrap: wrap;
    margin: -0.225rem;
    padding: 0.325rem 0.425rem;
  }
}

@media (max-width: 520px) {
  .dashboard-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 375px) {
  .dashboard-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
