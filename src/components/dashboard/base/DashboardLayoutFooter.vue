<template>
  <section ref="sectionRef" class="dashboard-layout-section" :class="{ editing }">
    <div class="dashboard-layout-section-divider" aria-hidden="true"></div>
    <div class="dashboard-layout-drawer">
      <div class="dashboard-layout-toolbar" :class="{ editing }">
        <button
          v-if="!editing"
          class="dashboard-layout-text-button"
          type="button"
          :title="t('dashboard.actions.editLayout')"
          @click="emit('start-edit')"
        >
          {{ t('dashboard.actions.editLayout') }}
        </button>
        <template v-else>
          <button
            class="dashboard-layout-text-button is-primary"
            type="button"
            :title="t('dashboard.actions.finishEditTitle')"
            @click="handleFinish"
          >
            {{ t('dashboard.actions.finishEdit') }}
          </button>
          <button
            class="dashboard-layout-text-button"
            type="button"
            :title="t('dashboard.actions.resetDefaultTitle')"
            @click="handleReset"
          >
            {{ t('dashboard.actions.resetDefault') }}
          </button>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'

const props = defineProps<{
  editing: boolean
}>()

const emit = defineEmits<{
  (e: 'start-edit'): void
  (e: 'finish-edit'): void
  (e: 'reset'): void
}>()

const sectionRef = ref<HTMLElement | null>(null)

function scrollToDashboardTop() {
  if (typeof window === 'undefined') return
  nextTick(() => {
    requestAnimationFrame(() => {
      const root = sectionRef.value?.closest('.dashboard-view') as HTMLElement | null
      if (root?.scrollIntoView) {
        root.scrollIntoView({ block: 'start', behavior: 'smooth' })
        return
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  })
}

function handleFinish() {
  emit('finish-edit')
  scrollToDashboardTop()
}

function handleReset() {
  emit('reset')
  scrollToDashboardTop()
}

watch(
  () => props.editing,
  (editing) => {
    if (editing) {
      scrollToDashboardTop()
    }
  }
)
</script>

<style scoped>
.dashboard-layout-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  margin-top: 1.65rem;
  padding-top: 0.75rem;
}

.dashboard-layout-section-divider {
  width: 100%;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0,
    var(--border-light) 8%,
    var(--border-light) 92%,
    transparent 100%
  );
  opacity: 0.78;
}

.dashboard-layout-drawer {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.dashboard-layout-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: 2rem;
  width: 100%;
}

.dashboard-layout-text-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2rem;
  padding: 0.22rem 0.2rem;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 0.82rem;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
}

.dashboard-layout-toolbar.editing .dashboard-layout-text-button {
  color: var(--text-secondary);
}

.dashboard-layout-text-button.is-primary,
.dashboard-layout-toolbar.editing .dashboard-layout-text-button:first-child {
  color: var(--color-primary);
}

@media (hover: hover) and (pointer: fine) {
  .dashboard-layout-text-button:hover {
    background: transparent;
    color: var(--text-primary);
  }
}
</style>
