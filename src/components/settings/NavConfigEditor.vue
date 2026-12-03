<template>
  <div class="nav-editor">
    <div class="nav-editor-hint">{{ t('settings.navigation.hint') }}</div>

    <!-- 模拟顶部菜单栏：| xx1 | xx2 | xx3 | 更多 ▾ |      | 图标1 | 图标2 | -->
    <div class="nav-mock-bar" :class="{ 'is-picking-target': Boolean(pendingMoreItem) }">
      <div class="nav-mock-left">
        <button
          v-for="(item, idx) in primarySlots"
          :key="`p-${idx}-${item.id}`"
          type="button"
          class="nav-mock-slot nav-mock-tab"
          :class="{
            'is-home': idx === 0,
            'is-selected': isSlotSelected('primary', idx),
            'is-target': isSlotTarget('primary', idx)
          }"
          :title="t(item.titleKey)"
          @click="handleSlotClick('primary', idx)"
        >
          <span v-if="idx === 0" class="nav-home-badge">{{
            t('settings.navigation.homeTag')
          }}</span>
          <span class="nav-mock-tab-label">{{ t(item.titleKey) }}</span>
        </button>

        <button
          type="button"
          class="nav-mock-more-btn"
          :class="{ 'is-open': moreExpanded }"
          @click="toggleMore"
        >
          <span>{{ t('settings.navigation.moreToggle') }}</span>
          <span class="nav-more-caret" aria-hidden="true">{{ moreExpanded ? '▴' : '▾' }}</span>
        </button>
      </div>

      <div class="nav-mock-right">
        <button
          v-for="(item, idx) in actionNavRoutes"
          :key="`a-${idx}-${item.id}`"
          type="button"
          class="nav-mock-slot nav-mock-icon-slot"
          :class="{
            'is-selected': isSlotSelected('action', idx),
            'is-target': isSlotTarget('action', idx)
          }"
          :title="t(item.titleKey)"
          @click="handleSlotClick('action', idx)"
        >
          <SvgIcon :name="item.icon" :size="18" />
        </button>
      </div>
    </div>

    <!-- 当前状态 / 默认主页提示 -->
    <div class="nav-editor-status">
      <span v-if="activeTip" class="nav-status-tip">{{ activeTip }}</span>
      <span v-else-if="defaultHomeRoute" class="nav-status-home">
        {{ t('settings.navigation.defaultHomeLabel', { name: t(defaultHomeRoute.titleKey) }) }}
      </span>
    </div>

    <!-- 点击“更多”后展开的未选中项列表 -->
    <div v-if="moreExpanded" class="nav-more-drawer">
      <div v-if="moreNavRoutes.length === 0" class="nav-more-empty">
        {{ t('settings.navigation.moreEmpty') }}
      </div>
      <div v-else class="nav-more-grid">
        <button
          v-for="item in moreNavRoutes"
          :key="item.id"
          type="button"
          class="nav-more-chip"
          :class="{ 'is-selected': pendingMoreId === item.id }"
          @click="handleMoreItemClick(item.id)"
        >
          <SvgIcon :name="item.icon" :size="15" class="nav-more-chip-icon" />
          <span class="nav-more-chip-label">{{ t(item.titleKey) }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import { useNavigation, type NavSlotGroup, type NavSlotRef } from '@/bridge'
import SvgIcon from '@/components/common/SvgIcon.vue'

const {
  primarySlots,
  actionNavRoutes,
  moreNavRoutes,
  defaultHomeRoute,
  swapNavSlots,
  assignNavSlot,
  resetNavConfig
} = useNavigation()

const selectedSlot = ref<NavSlotRef | null>(null)
const pendingMoreId = ref<string | null>(null)
const moreExpanded = ref(false)

const selectedSlotItem = computed(() => {
  if (!selectedSlot.value) return null
  const list = selectedSlot.value.group === 'primary' ? primarySlots.value : actionNavRoutes.value
  return list[selectedSlot.value.index] ?? null
})

const pendingMoreItem = computed(() => {
  if (!pendingMoreId.value) return null
  return moreNavRoutes.value.find((item) => item.id === pendingMoreId.value) ?? null
})

const activeTip = computed(() => {
  if (selectedSlotItem.value) {
    return t('settings.navigation.selectSlotTip', { name: t(selectedSlotItem.value.titleKey) })
  }
  if (pendingMoreItem.value) {
    return t('settings.navigation.selectMoreTip', { name: t(pendingMoreItem.value.titleKey) })
  }
  return ''
})

function isSlotSelected(group: NavSlotGroup, index: number): boolean {
  return selectedSlot.value?.group === group && selectedSlot.value?.index === index
}

function isSlotTarget(group: NavSlotGroup, index: number): boolean {
  if (pendingMoreItem.value) return true
  if (selectedSlot.value && !isSlotSelected(group, index)) return true
  return false
}

function toggleMore(): void {
  moreExpanded.value = !moreExpanded.value
  if (!moreExpanded.value) {
    pendingMoreId.value = null
  }
}

async function handleSlotClick(group: NavSlotGroup, index: number): Promise<void> {
  const clicked: NavSlotRef = { group, index }

  if (pendingMoreId.value) {
    const idToAssign = pendingMoreId.value
    pendingMoreId.value = null
    selectedSlot.value = null
    await assignNavSlot(clicked, idToAssign)
    return
  }

  if (selectedSlot.value) {
    if (isSlotSelected(group, index)) {
      selectedSlot.value = null
      return
    }
    const prev = selectedSlot.value
    selectedSlot.value = null
    await swapNavSlots(prev, clicked)
    return
  }

  selectedSlot.value = clicked
  moreExpanded.value = true
}

async function handleMoreItemClick(itemId: string): Promise<void> {
  if (selectedSlot.value) {
    const slot = selectedSlot.value
    selectedSlot.value = null
    pendingMoreId.value = null
    await assignNavSlot(slot, itemId)
    return
  }

  if (pendingMoreId.value === itemId) {
    pendingMoreId.value = null
  } else {
    pendingMoreId.value = itemId
  }
}

async function handleReset(): Promise<void> {
  selectedSlot.value = null
  pendingMoreId.value = null
  await resetNavConfig()
}

defineExpose({
  reset: handleReset
})
</script>

<style scoped>
.nav-editor {
  display: flex;
  flex-direction: column;
}

.nav-editor-hint {
  font-size: 0.8rem;
  color: var(--text-tertiary);
  margin-bottom: 0.65rem;
  line-height: 1.45;
}

/* 模拟菜单栏外框 */
.nav-mock-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 0.45rem 0.6rem;
  background: var(--bg-header, var(--bg-container));
  border: 1px solid var(--border-light);
  border-radius: 8px;
  gap: 0.45rem 0.5rem;
}

.nav-mock-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: 1 1 auto;
  gap: 0.35rem;
  min-width: 0;
}

.nav-mock-right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  margin-left: auto;
  gap: 0.35rem;
  padding-left: 0.5rem;
  border-left: 1px solid var(--border-light);
}

@media (max-width: 600px) {
  .nav-mock-bar {
    padding: 0.45rem 0.5rem;
  }

  .nav-mock-tab {
    padding: 0.34rem 0.5rem;
    font-size: 0.8rem;
  }

  .nav-mock-more-btn {
    padding: 0.34rem 0.45rem;
    font-size: 0.8rem;
  }

  .nav-mock-right {
    border-left: none;
    padding-left: 0;
  }
}

.nav-mock-slot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
  font-family: inherit;
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.nav-mock-tab {
  gap: 0.3rem;
  padding: 0.38rem 0.65rem;
  font-size: 0.84rem;
  font-weight: 500;
  white-space: nowrap;
}

.nav-mock-tab.is-home {
  border-color: var(--border-primary, var(--color-primary));
}

.nav-home-badge {
  font-size: 0.68rem;
  line-height: 1;
  padding: 0.14rem 0.28rem;
  border-radius: 4px;
  background: var(--color-primary);
  color: var(--text-white);
  font-weight: 600;
}

.nav-mock-tab-label {
  white-space: nowrap;
}

.nav-mock-icon-slot {
  width: 34px;
  height: 34px;
  padding: 0;
  color: var(--text-secondary);
}

.nav-mock-slot.is-target {
  border-style: dashed;
  border-color: var(--color-primary);
}

.nav-mock-slot.is-selected {
  border-style: solid;
  border-color: var(--color-primary);
  background: var(--component-quick-nav-item-active-bg, var(--bg-table-hover));
  color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary);
}

.nav-mock-more-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.38rem 0.55rem;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.84rem;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.nav-mock-more-btn.is-open {
  background: var(--bg-table-hover);
  color: var(--text-primary);
}

@media (hover: hover) and (pointer: fine) {
  .nav-mock-more-btn:hover {
    background: var(--bg-table-hover);
    color: var(--text-primary);
  }
}

.nav-more-caret {
  font-size: 0.72rem;
  opacity: 0.8;
}

/* 底部状态行 */
.nav-editor-status {
  margin-top: 0.45rem;
  font-size: 0.78rem;
  min-height: 1.25rem;
  color: var(--text-tertiary);
}

.nav-status-tip {
  color: var(--color-primary);
  font-weight: 500;
}

/* 展开的“更多”未选中项 */
.nav-more-drawer {
  margin-top: 0.5rem;
  padding: 0.6rem;
  border: 1px dashed var(--border-light);
  border-radius: 8px;
  background: var(--bg-container);
}

.nav-more-empty {
  font-size: 0.8rem;
  color: var(--text-tertiary);
  text-align: center;
  padding: 0.35rem 0;
}

.nav-more-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.nav-more-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.65rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: 0.82rem;
  font-family: inherit;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .nav-more-chip:hover {
    border-color: var(--color-primary);
  }
}

.nav-more-chip.is-selected {
  border-color: var(--color-primary);
  background: var(--component-quick-nav-item-active-bg, var(--bg-table-hover));
  color: var(--color-primary);
}

.nav-more-chip-icon {
  color: var(--text-secondary);
  flex-shrink: 0;
}

.nav-more-chip.is-selected .nav-more-chip-icon {
  color: var(--color-primary);
}

@media (max-width: 520px) {
  .nav-mock-bar {
    padding: 0.4rem 0.45rem;
    gap: 0.35rem;
  }

  .nav-mock-tab {
    padding: 0.32rem 0.48rem;
    font-size: 0.78rem;
  }

  .nav-mock-more-btn {
    padding: 0.32rem 0.42rem;
    font-size: 0.78rem;
  }

  .nav-mock-right {
    padding-left: 0.35rem;
    gap: 0.25rem;
  }

  .nav-mock-icon-slot {
    width: 30px;
    height: 30px;
  }
}
</style>
