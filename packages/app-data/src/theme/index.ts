import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const CUSTOM_THEMES_KEY = 'fmo_custom_themes'
export const ACTIVE_THEME_KEY = 'fmo_active_theme'
export const DEFAULT_THEME_ID = 'default'

export const CustomThemePresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  css: z.string(),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0)
})

export type CustomThemePreset = z.infer<typeof CustomThemePresetSchema>

export interface CssValidationResult {
  valid: boolean
  normalizedCss: string
  error?: string
}

export function normalizeThemeCss(cssText: string): string {
  return cssText.replace(/^\uFEFF/, '').trim()
}

export function validateThemeCss(cssText: string): CssValidationResult {
  const normalizedCss = normalizeThemeCss(cssText)
  if (!normalizedCss) {
    return { valid: false, normalizedCss: '', error: '主题 CSS 内容不能为空' }
  }
  if (normalizedCss.length > 512 * 1024) {
    return { valid: false, normalizedCss, error: '主题 CSS 大小超过 512KB 限制' }
  }
  if (/<\/?script\b/i.test(normalizedCss)) {
    return { valid: false, normalizedCss, error: '主题 CSS 不允许包含 script 标签' }
  }
  // 校验花括号平衡
  let depth = 0
  for (let i = 0; i < normalizedCss.length; i++) {
    const ch = normalizedCss[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth < 0) {
        return { valid: false, normalizedCss, error: '主题 CSS 花括号不匹配' }
      }
    }
  }
  if (depth !== 0) {
    return { valid: false, normalizedCss, error: '主题 CSS 花括号未闭合' }
  }
  return { valid: true, normalizedCss }
}

export class ThemeRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async listThemes(): Promise<CustomThemePreset[]> {
    const raw = await this.storage.getItem(CUSTOM_THEMES_KEY)
    if (!raw) return []
    try {
      const parsed = z.array(CustomThemePresetSchema).safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : []
    } catch {
      return []
    }
  }

  async saveThemes(themes: CustomThemePreset[]): Promise<void> {
    z.array(CustomThemePresetSchema).parse(themes)
    await this.storage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes))
  }

  async getActiveThemeId(): Promise<string> {
    const raw = await this.storage.getItem(ACTIVE_THEME_KEY)
    return raw && raw.trim() ? raw.trim() : DEFAULT_THEME_ID
  }

  async setActiveThemeId(themeId: string): Promise<void> {
    const next = themeId.trim() || DEFAULT_THEME_ID
    await this.storage.setItem(ACTIVE_THEME_KEY, next)
  }

  async upsertTheme(preset: CustomThemePreset): Promise<CustomThemePreset[]> {
    const validation = validateThemeCss(preset.css)
    if (!validation.valid) {
      throw new Error(validation.error || '无效的主题 CSS')
    }
    const cleanPreset: CustomThemePreset = {
      ...preset,
      name: preset.name.trim() || '自定义主题',
      css: validation.normalizedCss
    }
    CustomThemePresetSchema.parse(cleanPreset)
    const list = await this.listThemes()
    const idx = list.findIndex((t) => t.id === cleanPreset.id)
    if (idx >= 0) {
      list[idx] = cleanPreset
    } else {
      list.push(cleanPreset)
    }
    await this.saveThemes(list)
    return list
  }

  async deleteTheme(themeId: string): Promise<CustomThemePreset[]> {
    const list = await this.listThemes()
    const next = list.filter((t) => t.id !== themeId)
    await this.saveThemes(next)
    const active = await this.getActiveThemeId()
    if (active === themeId) {
      await this.setActiveThemeId(DEFAULT_THEME_ID)
    }
    return next
  }
}
