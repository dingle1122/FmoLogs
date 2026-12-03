<template>
  <div class="date-picker">
    <div class="date-picker-trigger" @click="toggleCalendar">
      <span class="trigger-text" :class="{ placeholder: !selectedDate }">{{ displayText }}</span>
      <span v-if="selectedDate" class="clear-btn" @click.stop="clearDate">×</span>
    </div>

    <Teleport to="body">
      <div v-if="showCalendar" class="calendar-popup">
        <!-- 头部：年份切换 -->
        <div class="calendar-nav">
          <button class="nav-btn" @click="prevMonth">&lt;</button>
          <div class="nav-title">
            <div class="nav-year">
              {{ currentYear }}{{ t('logs.calendar.yearSuffix') }}
              <span v-if="yearStats > 0" class="stats-badge">&#9733; {{ yearStats }}</span>
            </div>
            <div class="nav-month">
              {{ currentMonthLabel }}
              <span v-if="monthStats > 0" class="stats-badge">&#9733; {{ monthStats }}</span>
            </div>
          </div>
          <button class="nav-btn" @click="nextMonth">&gt;</button>
        </div>

        <!-- 星期 -->
        <div class="weekdays">
          <span v-for="day in weekDays" :key="day">{{ day }}</span>
        </div>

        <!-- 日期网格 -->
        <div class="days-grid">
          <div
            v-for="(day, index) in calendarDays"
            :key="index"
            class="day-cell"
            :class="{
              'other-month': !day.isCurrentMonth,
              'has-data': day.count > 0,
              selected: day.dateStr === selectedDate,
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
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { t, useI18nState } from '@/i18n'
import { formatUtcDateString, getTodayUtcDateString } from '@/utils/dateTime'
import { queryMonthlyCalendarStats } from '@/bridge'
import { useModalBackHandler, registerModal } from '../../composables/useModalBackHandler'

const props = defineProps({
  modelValue: {
    type: String,
    default: null
  },
  fromCallsign: {
    type: String,
    default: null
  },
  placeholder: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['update:modelValue'])

const showCalendar = ref(false)
useModalBackHandler([showCalendar])
const _unregCalendar = registerModal(
  () => showCalendar.value,
  () => {
    showCalendar.value = false
  },
  50
)
const currentYear = ref(new Date().getUTCFullYear())
const currentMonth = ref(new Date().getUTCMonth())

// 按需加载的统计数据
const dailyStats = ref({})
const yearStats = ref(0)
const monthStats = ref(0)
const loading = ref(false)
let statsRequestId = 0

const WEEKDAY_KEYS = [
  'logs.calendar.weekdays.0',
  'logs.calendar.weekdays.1',
  'logs.calendar.weekdays.2',
  'logs.calendar.weekdays.3',
  'logs.calendar.weekdays.4',
  'logs.calendar.weekdays.5',
  'logs.calendar.weekdays.6'
]

const MONTH_KEYS = [
  'logs.calendar.months.0',
  'logs.calendar.months.1',
  'logs.calendar.months.2',
  'logs.calendar.months.3',
  'logs.calendar.months.4',
  'logs.calendar.months.5',
  'logs.calendar.months.6',
  'logs.calendar.months.7',
  'logs.calendar.months.8',
  'logs.calendar.months.9',
  'logs.calendar.months.10',
  'logs.calendar.months.11'
]

const { locale } = useI18nState()
const firstDayOfWeek = computed(() => (locale.value === 'zh-CN' ? 1 : 0))
const currentMonthLabel = computed(() => t(MONTH_KEYS[currentMonth.value]))
const weekDays = computed(() =>
  Array.from({ length: 7 }, (_, i) => t(WEEKDAY_KEYS[(firstDayOfWeek.value + i) % 7]))
)

const selectedDate = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val)
})

const displayText = computed(() => {
  if (selectedDate.value) {
    return selectedDate.value
  }
  return props.placeholder || t('logs.calendar.selectDate')
})

// 加载当前月/年总数，以及日历可见日期（含相邻月份）的每日统计。
async function loadMonthStats() {
  const requestId = ++statsRequestId
  dailyStats.value = {}
  yearStats.value = 0
  monthStats.value = 0
  if (!props.fromCallsign) {
    loading.value = false
    return
  }

  loading.value = true
  try {
    const result = await queryMonthlyCalendarStats(
      props.fromCallsign,
      currentYear.value,
      currentMonth.value + 1,
      {
        startDate: calendarDays.value[0].dateStr,
        endDate: calendarDays.value[calendarDays.value.length - 1].dateStr
      }
    )
    if (requestId !== statsRequestId) return
    dailyStats.value = result.dailyStats
    yearStats.value = result.yearTotal
    monthStats.value = result.monthTotal
  } catch (err) {
    if (requestId !== statsRequestId) return
    console.error('加载月度统计失败:', err)
    dailyStats.value = {}
    yearStats.value = 0
    monthStats.value = 0
  } finally {
    if (requestId === statsRequestId) loading.value = false
  }
}

// 生成日历天数
const calendarDays = computed(() => {
  const days = []
  const firstDay = new Date(Date.UTC(currentYear.value, currentMonth.value, 1))
  const lastDay = new Date(Date.UTC(currentYear.value, currentMonth.value + 1, 0))

  // 获取当月第一天相对于周起始日的偏移天数
  const startOffset = (firstDay.getUTCDay() - firstDayOfWeek.value + 7) % 7

  // 填充上月日期
  const prevMonthLastDay = new Date(Date.UTC(currentYear.value, currentMonth.value, 0))
  for (let i = startOffset - 1; i >= 0; i--) {
    const day = prevMonthLastDay.getUTCDate() - i
    const dateStr = formatDateStr(currentYear.value, currentMonth.value - 1, day)
    days.push({
      day,
      dateStr,
      isCurrentMonth: false,
      count: dailyStats.value[dateStr] || 0,
      isToday: false
    })
  }

  // 当月日期
  const todayStr = getTodayUtcDateString()

  for (let day = 1; day <= lastDay.getUTCDate(); day++) {
    const dateStr = formatDateStr(currentYear.value, currentMonth.value, day)
    days.push({
      day,
      dateStr,
      isCurrentMonth: true,
      count: dailyStats.value[dateStr] || 0,
      isToday: dateStr === todayStr
    })
  }

  // 填充下月日期，补齐6行
  const remainingDays = 42 - days.length
  for (let day = 1; day <= remainingDays; day++) {
    const dateStr = formatDateStr(currentYear.value, currentMonth.value + 1, day)
    days.push({
      day,
      dateStr,
      isCurrentMonth: false,
      count: dailyStats.value[dateStr] || 0,
      isToday: false
    })
  }

  return days
})

function formatDateStr(year, month, day) {
  // 处理跨年的情况
  return formatUtcDateString(new Date(Date.UTC(year, month, day)))
}

function toggleCalendar() {
  showCalendar.value = !showCalendar.value
  if (showCalendar.value) {
    loadMonthStats()
  }
}

function prevMonth() {
  if (currentMonth.value === 0) {
    currentMonth.value = 11
    currentYear.value--
  } else {
    currentMonth.value--
  }
  loadMonthStats()
}

function nextMonth() {
  if (currentMonth.value === 11) {
    currentMonth.value = 0
    currentYear.value++
  } else {
    currentMonth.value++
  }
  loadMonthStats()
}

function selectDate(day) {
  selectedDate.value = day.dateStr
  showCalendar.value = false
}

function clearDate() {
  selectedDate.value = null
}

// 当选中日期变化时，跳转到对应月份
watch(
  () => props.modelValue,
  (newVal) => {
    if (newVal) {
      const [year, month] = newVal.split('-').map(Number)
      if (year !== currentYear.value || month - 1 !== currentMonth.value) {
        currentYear.value = year
        currentMonth.value = month - 1
        if (showCalendar.value) {
          loadMonthStats()
        }
      }
    }
  }
)

// 切换语言时周起始日可能变化，若日历正打开则刷新可见范围统计
watch(locale, () => {
  if (showCalendar.value) {
    loadMonthStats()
  }
})

// 切换呼号时刷新或失效旧统计，避免不同台站的数据混用。
watch(
  () => props.fromCallsign,
  () => {
    if (showCalendar.value) {
      loadMonthStats()
    } else {
      statsRequestId++
      dailyStats.value = {}
      yearStats.value = 0
      monthStats.value = 0
      loading.value = false
    }
  }
)

// ESC 关闭日历
function handleKeydown(e) {
  if (e.key === 'Escape' && showCalendar.value) {
    showCalendar.value = false
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  statsRequestId++
  document.removeEventListener('keydown', handleKeydown)
  _unregCalendar()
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
  gap: 0.5rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--filter-control-border);
  border-radius: 4px;
  cursor: pointer;
  background: var(--filter-control-bg);
  color: var(--text-primary);
  font-size: 0.9rem;
  white-space: nowrap;
  min-width: 110px;
  height: 32px;
  box-sizing: border-box;
}

@media (hover: hover) and (pointer: fine) {
  .clear-btn:hover {
    color: var(--component-date-picker-clear-hover-text);
  }
}

.trigger-text.placeholder {
  color: var(--text-secondary);
  font-weight: 350;
  opacity: 0.85;
}

.calendar-backdrop {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 999;
  background: var(--alpha-black-40);
}

.calendar-popup {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: var(--filter-panel-bg);
  border: 1px solid var(--filter-panel-border);
  border-radius: 12px;
  box-shadow: 0 8px 32px var(--alpha-black-20);
  z-index: 1000;
  padding: 1.25rem;
  width: 340px;
  max-width: 95vw;
}

/* 导航栏 */
.calendar-nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
}

.nav-btn {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-primary);
  background: var(--bg-input);
  cursor: pointer;
  color: var(--text-primary);
  border-radius: 8px;
  transition: all 0.2s;
  font-size: 1.2rem;
  font-weight: bold;
}

@media (hover: hover) and (pointer: fine) {
  .nav-btn:hover {
    background: var(--component-date-picker-nav-hover-bg);
    border-color: var(--component-date-picker-nav-hover-border);
  }
}

.nav-title {
  text-align: center;
}

.nav-year {
  font-size: 1rem;
  color: var(--text-secondary);
  margin-bottom: 2px;
}

.nav-month {
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--text-primary);
}

.stats-badge {
  font-size: 1rem;
  font-weight: 500;
  color: var(--component-date-picker-stats-text);
}

/* 星期栏 */
.weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  margin-bottom: 0.5rem;
}

.weekdays span {
  text-align: center;
  font-size: 0.75rem;
  color: var(--text-disabled);
  padding: 0.5rem 0;
  font-weight: 500;
}

/* 日期网格 */
.days-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}

@supports not (display: grid) {
  .weekdays {
    display: flex;
  }

  .weekdays span {
    flex: 0 0 14.2857%;
  }

  .days-grid {
    display: flex;
    flex-wrap: wrap;
  }

  .day-cell {
    width: 14.2857%;
    box-sizing: border-box;
  }
}

.day-cell {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: all 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .day-cell:hover {
    background: var(--component-date-picker-day-hover-bg);
  }

  .day-cell.has-data:hover {
    background: var(--component-date-picker-day-has-data-hover-bg);
  }

  .day-cell.selected:hover {
    background: var(--component-date-picker-day-selected-bg);
  }
}

.day-cell.selected.today {
  border-color: var(--component-date-picker-day-selected-border);
}

.day-number {
  line-height: 1;
}

/* 通联数徽章 */
.day-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  font-size: 0.65rem;
  font-weight: 600;
  line-height: 16px;
  text-align: center;
  color: var(--component-date-picker-badge-text);
  background: var(--component-date-picker-badge-bg);
  border-radius: 8px;
}

.day-cell.selected .day-badge {
  background: var(--alpha-white-30);
}
</style>
