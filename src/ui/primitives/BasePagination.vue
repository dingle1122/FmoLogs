<template>
  <div v-if="totalPages >= 1" class="pagination">
    <button type="button" :disabled="page <= 1" class="page-btn" @click="emit('update:page', 1)">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        width="14"
        height="14"
      >
        <polyline points="11 17 6 12 11 7" />
        <polyline points="18 17 13 12 18 7" />
      </svg>
    </button>
    <button
      type="button"
      :disabled="page <= 1"
      class="page-btn"
      @click="emit('update:page', page - 1)"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        width="14"
        height="14"
      >
        <polyline points="15 18 9 12 15 6" />
      </svg>
    </button>

    <div class="page-info">
      <input
        v-if="isEditing"
        ref="pageInputRef"
        type="number"
        class="page-jump-input"
        :value="page"
        :min="1"
        :max="totalPages"
        @blur="handleJump"
        @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        @keydown.esc.prevent="isEditing = false"
      />
      <button v-else type="button" class="page-current" @click="startEditing">
        {{ page }}
      </button>
      <span class="page-sep">/</span>
      <span class="page-total">{{ totalPages }}</span>
      <span class="page-total-records">({{ total }})</span>
    </div>

    <button
      type="button"
      :disabled="page >= totalPages"
      class="page-btn"
      @click="emit('update:page', page + 1)"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        width="14"
        height="14"
      >
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </button>
    <button
      type="button"
      :disabled="page >= totalPages"
      class="page-btn"
      @click="emit('update:page', totalPages)"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        width="14"
        height="14"
      >
        <polyline points="13 17 18 12 13 7" />
        <polyline points="6 17 11 12 6 7" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'

const props = defineProps<{
  page: number
  totalPages: number
  total: number
}>()

const emit = defineEmits<{
  (e: 'update:page', page: number): void
}>()

const isEditing = ref(false)
const pageInputRef = ref<HTMLInputElement | null>(null)

async function startEditing() {
  isEditing.value = true
  await nextTick()
  pageInputRef.value?.focus()
  pageInputRef.value?.select()
}

function handleJump(e: Event) {
  isEditing.value = false
  const val = Number((e.target as HTMLInputElement).value)
  if (!Number.isFinite(val)) return
  const clamped = Math.max(1, Math.min(props.totalPages, Math.round(val)))
  if (clamped !== props.page) {
    emit('update:page', clamped)
  }
}
</script>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.75rem 0;
}

.page-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  margin: 0 3px;
  border-radius: 6px;
  border: 1px solid var(--border-primary);
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
}

.page-btn:hover:not(:disabled) {
  border-color: var(--component-page-nav-button-hover-border);
  background: var(--component-page-nav-button-hover-bg);
}

.page-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.page-info {
  display: inline-flex;
  align-items: center;
  margin: 0 10px;
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.88rem;
}

.page-current {
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  font-weight: 700;
  color: var(--text-primary);
  cursor: pointer;
}

.page-jump-input {
  width: 52px;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid var(--component-page-nav-input-focus-border);
  background: var(--bg-input);
  color: var(--text-primary);
  text-align: center;
  font-family: inherit;
}

.page-sep {
  margin: 0 5px;
  color: var(--text-tertiary);
}

.page-total {
  color: var(--text-secondary);
}

.page-total-records {
  margin-left: 8px;
  font-size: 0.8rem;
  color: var(--text-tertiary);
}
</style>
