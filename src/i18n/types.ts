import type { zhCN } from './locales/zh-CN'

export type SupportedLocale = 'zh-CN' | 'en-US'
export type LocalePreference = 'auto' | SupportedLocale

/**
 * 以 zh-CN 字典结构递归派生严格的消息 Schema，确保其他语言包在编译期防漏翻、防多余键。
 */
export type DeepMessageSchema<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepMessageSchema<T[K]>
}

export type MessageSchema = DeepMessageSchema<typeof zhCN>

type JoinPath<A extends string, B extends string> = `${A}.${B}`

export type MessageKey<T = MessageSchema> = {
  [K in keyof T & string]: T[K] extends string ? K : JoinPath<K, MessageKey<T[K]>>
}[keyof T & string]

export type MessageParams = Record<string, string | number | boolean | null | undefined>
