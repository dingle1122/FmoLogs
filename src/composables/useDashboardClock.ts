import { computed, onMounted, onUnmounted, ref } from 'vue'
import { formatDateTime, formatIsoDateTime } from '@/utils/dateTime'

export interface HeroClockStateInput {
  hasSpeaker: boolean
  localTime: boolean
  utcTime: boolean
  hasClockPrefix?: boolean
}

export interface HeroClockState {
  showClock: boolean
  showStackedClock: boolean
  showClockBar: boolean
}

export function resolveHeroClockState(input: HeroClockStateInput): HeroClockState {
  const hasSpeaker = Boolean(input.hasSpeaker)
  const localTime = Boolean(input.localTime)
  const utcTime = Boolean(input.utcTime)
  const hasClockPrefix = Boolean(input.hasClockPrefix)
  const showClock = hasSpeaker && (localTime || utcTime)
  const showStackedClock = hasSpeaker && localTime && utcTime
  return {
    showClock,
    showStackedClock,
    showClockBar: showClock || hasClockPrefix
  }
}

export function useDashboardClock() {
  const now = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | null = null

  const currentDate = computed(() => new Date(now.value))
  const currentLocalIso = computed(() => formatIsoDateTime(currentDate.value, 'local'))
  const currentUtcIso = computed(() => formatIsoDateTime(currentDate.value, 'utc'))
  const currentLocalTimeText = computed(() =>
    formatDateTime(currentDate.value, { timeZone: 'local', showUtcOffset: true })
  )
  const currentUtcTimeText = computed(() =>
    formatDateTime(currentDate.value, { timeZone: 'utc', showUtcOffset: true })
  )

  onMounted(() => {
    timer = setInterval(() => {
      now.value = Date.now()
    }, 1000)
  })

  onUnmounted(() => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  })

  return {
    now,
    currentDate,
    currentLocalIso,
    currentUtcIso,
    currentLocalTimeText,
    currentUtcTimeText
  }
}
