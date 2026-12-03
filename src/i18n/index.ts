import { ref, readonly } from 'vue'
import { enUS } from './locales/en-US'
import { zhCN } from './locales/zh-CN'
import type {
  LocalePreference,
  MessageKey,
  MessageParams,
  MessageSchema,
  SupportedLocale
} from './types'

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = ['zh-CN', 'en-US'] as const
export const FALLBACK_LOCALE: SupportedLocale = 'zh-CN'

const MESSAGES: Record<SupportedLocale, MessageSchema> = {
  'zh-CN': zhCN,
  'en-US': enUS
}

const currentPreference = ref<LocalePreference>('auto')
const currentLocale = ref<SupportedLocale>(FALLBACK_LOCALE)

/**
 * 解析语言偏好（'auto' 时读取 navigator.languages / navigator.language，未命中回退至 zh-CN）。
 */
export function resolveLocale(
  preference: LocalePreference,
  navigatorLanguages?: readonly string[]
): SupportedLocale {
  if (preference === 'zh-CN' || preference === 'en-US') {
    return preference
  }

  const candidates =
    navigatorLanguages ??
    (typeof navigator !== 'undefined'
      ? Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : [])

  for (const raw of candidates) {
    const lower = String(raw || '')
      .trim()
      .toLowerCase()
    if (!lower) continue
    if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-CN'
    if (lower === 'en' || lower.startsWith('en-')) return 'en-US'
  }

  return FALLBACK_LOCALE
}

function syncDocumentLang(locale: SupportedLocale): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale
  }
}

export function setLocalePreference(
  preference: LocalePreference,
  navigatorLanguages?: readonly string[]
): SupportedLocale {
  currentPreference.value = preference
  const resolved = resolveLocale(preference, navigatorLanguages)
  currentLocale.value = resolved
  syncDocumentLang(resolved)
  return resolved
}

export function getActiveLocale(): SupportedLocale {
  return currentLocale.value
}

export function getActiveLocalePreference(): LocalePreference {
  return currentPreference.value
}

function lookupMessage(dict: Record<string, any>, key: string): string | undefined {
  const segments = key.split('.')
  let cursor: any = dict
  for (const seg of segments) {
    if (cursor && typeof cursor === 'object' && seg in cursor) {
      cursor = cursor[seg]
    } else {
      return undefined
    }
  }
  return typeof cursor === 'string' ? cursor : undefined
}

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name: string) => {
    const val = params[name]
    return val === undefined || val === null ? '' : String(val)
  })
}

/**
 * 零 eval / 零 new Function 的动态查词函数：命中返回翻译文本，未命中返回 undefined。
 */
export function translateIfExists(key: string, params?: MessageParams): string | undefined {
  const locale = currentLocale.value
  const primary = lookupMessage(MESSAGES[locale], key)
  if (primary !== undefined) {
    return interpolate(primary, params)
  }
  if (locale !== FALLBACK_LOCALE) {
    const fallback = lookupMessage(MESSAGES[FALLBACK_LOCALE], key)
    if (fallback !== undefined) {
      return interpolate(fallback, params)
    }
  }
  return undefined
}

/**
 * 零 eval / 零 new Function 的类型安全翻译函数（Chrome 51 & Tauri CSP 安全）。
 */
export function t(key: MessageKey, params?: MessageParams): string {
  return translateIfExists(key, params) ?? key
}

export function useI18nState() {
  return {
    locale: readonly(currentLocale),
    preference: readonly(currentPreference),
    t,
    setLocalePreference
  }
}

export type { LocalePreference, MessageKey, MessageParams, MessageSchema, SupportedLocale }
