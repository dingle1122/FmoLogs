<template>
  <div v-if="totalPages >= 1" class="pagination">
    <button
      :disabled="disabled || currentPage === 1"
      class="page-btn nav-btn"
      @click="$emit('page-change', 1)"
    >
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
      :disabled="disabled || currentPage === 1"
      class="page-btn"
      @click="$emit('page-change', currentPage - 1)"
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
        ref="pageInput"
        type="number"
        class="page-jump-input"
        :value="currentPage"
        :min="1"
        :max="totalPages"
        :disabled="disabled"
        :aria-label="t('logs.pagination.jumpAriaLabel')"
        @blur="handleJump"
        @keydown.enter.prevent="$event.target.blur()"
        @keydown.esc.prevent="isEditing = false"
      />
      <button
        v-else
        class="page-current"
        :disabled="disabled"
        :title="t('logs.pagination.jumpTitle')"
        :aria-label="t('logs.pagination.jumpTitle')"
        @click="startEditing"
      >
        {{ currentPage }}
      </button>
      <span class="page-sep">/</span>
      <span class="page-total">{{ totalPages }}</span>
      <template v-if="totalRecords !== undefined">
        <span class="page-total-records">{{
          t('logs.pagination.totalRecords', { total: totalRecords })
        }}</span>
      </template>
    </div>
    <button
      :disabled="disabled || currentPage === totalPages || totalPages === 0"
      class="page-btn"
      @click="$emit('page-change', currentPage + 1)"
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
      :disabled="disabled || currentPage === totalPages || totalPages === 0"
      class="page-btn nav-btn"
      @click="$emit('page-change', totalPages)"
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

<script setup>
import { nextTick, ref } from 'vue'
import { t } from '@/i18n'

const isEditing = ref(false)
const pageInput = ref(null)

async function startEditing() {
  isEditing.value = true
  await nextTick()
  pageInput.value?.focus()
  pageInput.value?.select()
}

const props = defineProps({
  currentPage: {
    type: Number,
    required: true
  },
  totalPages: {
    type: Number,
    required: true
  },
  totalRecords: {
    type: Number,
    default: undefined
  },
  disabled: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['page-change'])

function handleJump(event) {
  if (!isEditing.value) return
  isEditing.value = false
  const val = Number(event.target.value)
  if (!props.disabled && Number.isInteger(val) && val >= 1 && val <= props.totalPages) {
    emit('page-change', val)
  } else {
    event.target.value = props.currentPage
  }
}
</script>

<style scoped>
.pagination {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.75rem 0;
  background: var(--bg-container);
  border-top: 1px solid var(--border-light);
  flex-wrap: nowrap;
  min-height: 50px;
}

.page-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--border-primary);
  background: var(--bg-container);
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  color: var(--text-secondary);
  transition: all 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .page-btn:hover:not(:disabled) {
    background: var(--component-page-nav-button-hover-bg);
    border-color: var(--component-page-nav-button-hover-border);
  }
}

.page-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.page-info {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  margin: 0 0.5rem;
  white-space: nowrap;
  flex-shrink: 0;
}

.page-current,
.page-jump-input {
  width: 42px;
  height: 30px;
  text-align: center;
  font-size: 0.9rem;
  font-weight: 600;
  font-family: inherit;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-primary);
  padding: 0 0.2rem;
  -moz-appearance: textfield;
  appearance: textfield;
  box-sizing: border-box;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.page-current {
  border-color: transparent;
  background: transparent;
  cursor: pointer;
}

.page-current:focus-visible {
  outline: 2px solid var(--component-page-nav-input-focus-border);
  outline-offset: 1px;
}

.page-jump-input::-webkit-outer-spin-button,
.page-jump-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  appearance: none;
  margin: 0;
}

.page-jump-input:focus {
  outline: none;
  border-color: transparent;
  box-shadow: none;
}

.page-current:disabled,
.page-jump-input:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.page-sep {
  color: var(--text-tertiary);
  font-size: 0.85rem;
}

.page-total {
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.9rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.page-total-records {
  color: var(--text-tertiary);
  font-size: 0.8rem;
  margin-left: 0.35rem;
}

@media (max-width: 760px) {
  .pagination {
    display: none;
  }

  .nav-btn {
    display: none;
  }
}

@media (max-width: 480px) {
  .page-info {
    font-size: 0.8rem;
    margin: 0 0.3rem;
  }

  .page-current,
  .page-jump-input {
    width: 36px;
    height: 28px;
    font-size: 0.85rem;
  }

  .page-total-records {
    display: none;
  }
}
</style>
