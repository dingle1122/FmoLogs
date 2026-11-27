<template>
  <div class="date-picker">
    <div class="date-picker-trigger" @click="toggleCalendar">
      <span class="trigger-text" :class="{ placeholder: !modelValue }">
        {{ modelValue || placeholder || 'YYYY-MM-DD' }}
      </span>
      <span v-if="modelValue" class="clear-btn" @click.stop="clearDate">&times;</span>
    </div>

    <div v-if="showCalendar" class="calendar-popup">
      <div class="calendar-nav">
        <button type="button" class="nav-btn" @click="prevMonth">&lt;</button>
        <div class="nav-title">
          <div class="nav-year">
            {{ currentYear }}
            <span v-if="yearTotal > 0" class="stats-badge">&#9733; {{ yearTotal }}</span>
          </div>
          <div class="nav-month">
            {{ currentMonth + 1 }}
            <span v-if="monthTotal > 0" class="stats-badge">&#9733; {{ monthTotal }}</span>
          </div>
        </div>
        <button type="button" class="nav-btn" @click="nextMonth">&gt;</button>
      </div>

      <div class="weekdays">
        <span v-for="day in weekDays" :key="day" class="weekday-cell">{{ day }}</span>
      </div>

      <div class="days-grid">
        <div
          v-for="(day, index) in calendarDays"
          :key="index"
          class="day-cell"
          :class="{
            'other-month': !day.isCurrentMonth,
            'has-data': day.count > 0,
            selected: day.dateStr === modelValue,
            today: day.isToday
          }"
          @click="selectDate(day)"
        >
          <span class="day-number">{{ day.day }}</span>
          <span v-if="day.count > 0" class="day-badge">{{ day.count }}</span>
        </div>
      </div>
    </div>

    <div v-if="showCalendar" class="calendar-backdrop" @click="showCalendar = false"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatUtcDate } from '@fmologs/qso-core'
import { useBridge } from '@/bridge'

const props = defineProps<{
  modelValue?: string
  placeholder?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | undefined): void
}>()

const bridge = useBridge()
const showCalendar = ref(false)
const nowDate = new Date()
const currentYear = ref(nowDate.getUTCFullYear())
const currentMonth = ref(nowDate.getUTCMonth())
const dayCountMap = ref<Record<string, number>>({})
const yearTotal = ref(0)
const monthTotal = ref(0)

const weekDays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const todayUtc = computed(() => formatUtcDate(Math.floor(Date.now() / 1000)))

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

async function loadMonthCounts() {
  const yearStr = String(currentYear.value)
  const monthStr = pad2(currentMonth.value + 1)
  const startUtcDate = `${yearStr}-01-01`
  const endUtcDate = `${yearStr}-12-31`
  const callsigns = bridge.viewScope.activeQueryCallsigns.value
  const page = await bridge.engine.queryPage({
    fromCallsigns: callsigns.length > 0 ? callsigns : undefined,
    startUtcDate,
    endUtcDate,
    page: 1,
    pageSize: 10000
  })
  const counts: Record<string, number> = {}
  let mTotal = 0
  const monthPrefix = `${yearStr}-${monthStr}-`
  for (const r of page.items) {
    counts[r.utcDate] = (counts[r.utcDate] || 0) + 1
    if (r.utcDate.startsWith(monthPrefix)) mTotal++
  }
  dayCountMap.value = counts
  yearTotal.value = page.total
  monthTotal.value = mTotal
}

const calendarDays = computed(() => {
  const year = currentYear.value
  const month = currentMonth.value
  const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const prevMonthDays = new Date(Date.UTC(year, month, 0)).getUTCDate()

  const cells: Array<{
    day: number
    dateStr: string
    isCurrentMonth: boolean
    isToday: boolean
    count: number
  }> = []

  for (let i = firstDay - 1; i >= 0; i--) {
    const d = prevMonthDays - i
    const prevM = month === 0 ? 11 : month - 1
    const prevY = month === 0 ? year - 1 : year
    const dateStr = `${prevY}-${pad2(prevM + 1)}-${pad2(d)}`
    cells.push({
      day: d,
      dateStr,
      isCurrentMonth: false,
      isToday: dateStr === todayUtc.value,
      count: dayCountMap.value[dateStr] || 0
    })
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${pad2(month + 1)}-${pad2(d)}`
    cells.push({
      day: d,
      dateStr,
      isCurrentMonth: true,
      isToday: dateStr === todayUtc.value,
      count: dayCountMap.value[dateStr] || 0
    })
  }

  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d++) {
    const nextM = month === 11 ? 0 : month + 1
    const nextY = month === 11 ? year + 1 : year
    const dateStr = `${nextY}-${pad2(nextM + 1)}-${pad2(d)}`
    cells.push({
      day: d,
      dateStr,
      isCurrentMonth: false,
      isToday: dateStr === todayUtc.value,
      count: dayCountMap.value[dateStr] || 0
    })
  }

  return cells
})

function toggleCalendar() {
  showCalendar.value = !showCalendar.value
  if (showCalendar.value) {
    if (props.modelValue && /^\d{4}-\d{2}-\d{2}$/.test(props.modelValue)) {
      const [y, m] = props.modelValue.split('-').map(Number)
      currentYear.value = y
      currentMonth.value = m - 1
    }
    void loadMonthCounts()
  }
}

function prevMonth() {
  if (currentMonth.value === 0) {
    currentMonth.value = 11
    currentYear.value--
  } else {
    currentMonth.value--
  }
}

function nextMonth() {
  if (currentMonth.value === 11) {
    currentMonth.value = 0
    currentYear.value++
  } else {
    currentMonth.value++
  }
}

function selectDate(day: { dateStr: string }) {
  emit('update:modelValue', day.dateStr)
  showCalendar.value = false
}

function clearDate() {
  emit('update:modelValue', undefined)
}

watch([currentYear, currentMonth], () => {
  if (showCalendar.value) void loadMonthCounts()
})
</script>

<style scoped>
.date-picker {
  position: relative;
  display: inline-block;
}

.date-picker-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  min-width: 124px;
  padding: 0.4rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--filter-control-border);
  background: var(--filter-control-bg);
  color: var(--text-primary);
  font-family: 'IntelOneMono', ui-monospace, monospace;
  font-size: 0.84rem;
  cursor: pointer;
}

.date-picker-trigger:hover {
  border-color: var(--filter-control-hover-border);
}

.trigger-text.placeholder {
  color: var(--text-tertiary);
}

.clear-btn {
  margin-left: 6px;
  color: var(--text-tertiary);
  font-size: 15px;
  line-height: 1;
}

.clear-btn:hover {
  color: var(--component-date-picker-clear-hover-text);
}

.calendar-backdrop {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 999;
}

.calendar-popup {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 1000;
  width: 288px;
  padding: 12px;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px solid var(--border-primary);
  box-shadow: 0 8px 24px var(--shadow-modal);
}

.calendar-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.nav-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--theme-surface-subtle);
  color: var(--text-primary);
  cursor: pointer;
}

.nav-btn:hover {
  background: var(--component-date-picker-nav-hover-bg);
  border-color: var(--component-date-picker-nav-hover-border);
}

.nav-title {
  text-align: center;
  font-size: 0.86rem;
  font-weight: 600;
}

.stats-badge {
  margin-left: 4px;
  font-size: 0.72rem;
  color: var(--component-date-picker-stats-text);
}

.weekdays,
.days-grid {
  display: flex;
  flex-wrap: wrap;
}

.weekday-cell {
  width: 14.2857%;
  text-align: center;
  font-size: 0.74rem;
  color: var(--text-tertiary);
  padding-bottom: 6px;
}

.day-cell {
  width: 14.2857%;
  height: 38px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
  position: relative;
}

.day-cell:hover {
  background: var(--component-date-picker-day-hover-bg);
}

.day-cell.other-month {
  opacity: 0.38;
}

.day-cell.has-data:hover {
  background: var(--component-date-picker-day-has-data-hover-bg);
}

.day-cell.today {
  border: 1px solid var(--component-date-picker-day-selected-border);
  font-weight: 700;
}

.day-cell.selected {
  background: var(--component-date-picker-day-selected-bg);
  color: var(--theme-text-inverse);
}

.day-badge {
  font-size: 0.62rem;
  line-height: 1;
  padding: 1px 4px;
  border-radius: 999px;
  background: var(--component-date-picker-badge-bg);
  color: var(--component-date-picker-badge-text);
  margin-top: 1px;
}

.day-cell.selected .day-badge {
  background: var(--bg-card);
  color: var(--component-date-picker-day-selected-bg);
}
</style>
