<template>
  <section class="settings-section fmo-card">
    <div class="section-head">
      <h3 class="section-title">{{ t('settings.sections.navigation') }}</h3>
      <button type="button" class="fmo-btn fmo-btn-sm" @click="handleReset">
        {{ t('settings.navigation.resetDefault') }}
      </button>
    </div>
    <p class="section-hint">{{ t('settings.navigation.hint') }}</p>

    <div class="nav-list">
      <div v-for="(item, idx) in orderedItems" :key="item.id" class="nav-row">
        <label class="nav-toggle">
          <input
            type="checkbox"
            :checked="item.visible"
            :disabled="Boolean(item.pinnedVisible)"
            @change="toggleVisibility(item.id)"
          />
          <span class="nav-title">{{ t(item.titleKey) }}</span>
        </label>
        <div class="nav-order-btns">
          <button
            type="button"
            class="fmo-btn fmo-btn-sm"
            :disabled="idx === 0"
            @click="moveItem(item.id, -1)"
          >
            &uarr;
          </button>
          <button
            type="button"
            class="fmo-btn fmo-btn-sm down-btn"
            :disabled="idx === orderedItems.length - 1"
            @click="moveItem(item.id, 1)"
          >
            &darr;
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useNavigation } from '@/router/navRegistry'
import { useToast } from '@/ui/primitives'

const { orderedItems, moveItem, toggleVisibility, resetNavigation } = useNavigation()
const toast = useToast()

async function handleReset() {
  await resetNavigation()
  toast.success(t('common.actions.reset'))
}
</script>

<style scoped>
.settings-section {
  padding: 16px;
  margin-bottom: 14px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.section-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.section-hint {
  margin: 0 0 12px 0;
  font-size: 0.82rem;
  color: var(--text-tertiary);
}

.nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 8px;
  margin-bottom: 6px;
  background: var(--theme-surface-subtle);
  border: 1px solid var(--border-secondary);
}

.nav-toggle {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.nav-title {
  margin-left: 8px;
  font-size: 0.88rem;
}

.nav-order-btns {
  display: flex;
  align-items: center;
}

.down-btn {
  margin-left: 6px;
}
</style>
