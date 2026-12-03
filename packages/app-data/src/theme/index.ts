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

export type ThemeCssErrorCode =
  | 'CSS_EMPTY'
  | 'CSS_TOO_LARGE'
  | 'CSS_FORBIDDEN_SCRIPT'
  | 'CSS_UNBALANCED_BRACES'

export interface CssValidationResult {
  valid: boolean
  normalizedCss: string
  errorCode?: ThemeCssErrorCode
  error?: string
}

export function normalizeThemeCss(cssText: string): string {
  return cssText.replace(/^\uFEFF/, '').trim()
}

export function validateThemeCss(cssText: string): CssValidationResult {
  const normalizedCss = normalizeThemeCss(cssText)
  if (!normalizedCss) {
    return { valid: false, normalizedCss: '', errorCode: 'CSS_EMPTY', error: 'CSS_EMPTY' }
  }
  if (normalizedCss.length > 512 * 1024) {
    return { valid: false, normalizedCss, errorCode: 'CSS_TOO_LARGE', error: 'CSS_TOO_LARGE' }
  }
  if (/<\/?(script|style)\b/i.test(normalizedCss)) {
    return {
      valid: false,
      normalizedCss,
      errorCode: 'CSS_FORBIDDEN_SCRIPT',
      error: 'CSS_FORBIDDEN_SCRIPT'
    }
  }
  const withoutComments = normalizedCss.replace(/\/\*[\s\S]*?\*\//g, '')
  const decodedCss = withoutComments
    .replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?/g, (_m, hex: string) => {
      const codePoint = parseInt(hex, 16)
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
        return '\uFFFD'
      }
      try {
        return String.fromCodePoint(codePoint)
      } catch {
        return '\uFFFD'
      }
    })
    .replace(/\\([^\r\n\f])/g, '$1')

  const isForbiddenCssUrl = (rawUrl: string): boolean => {
    // eslint-disable-next-line no-control-regex
    const compact = rawUrl.trim().replace(/[\x00-\x20]+/g, '')
    return (
      /^(https?:|\/\/|javascript:|vbscript:)/i.test(compact) ||
      (/^data:/i.test(compact) && !/^data:image\//i.test(compact))
    )
  }

  if (/@import\b/i.test(decodedCss) || /expression\s*\(/i.test(decodedCss)) {
    return {
      valid: false,
      normalizedCss,
      errorCode: 'CSS_FORBIDDEN_SCRIPT',
      error: 'CSS_FORBIDDEN_SCRIPT'
    }
  }
  const urlPattern = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi
  let urlMatch: RegExpExecArray | null
  while ((urlMatch = urlPattern.exec(decodedCss)) !== null) {
    const rawUrl = urlMatch[1] ?? urlMatch[2] ?? urlMatch[3] ?? ''
    if (isForbiddenCssUrl(rawUrl)) {
      return {
        valid: false,
        normalizedCss,
        errorCode: 'CSS_FORBIDDEN_SCRIPT',
        error: 'CSS_FORBIDDEN_SCRIPT'
      }
    }
  }
  const imageSetPattern = /(?:-webkit-)?image-set\s*\(([^)]*)\)/gi
  let imageSetMatch: RegExpExecArray | null
  while ((imageSetMatch = imageSetPattern.exec(decodedCss)) !== null) {
    const body = imageSetMatch[1] ?? ''
    const stringUrlPattern = /"([^"]*)"|'([^']*)'/g
    let strMatch: RegExpExecArray | null
    while ((strMatch = stringUrlPattern.exec(body)) !== null) {
      const rawUrl = strMatch[1] ?? strMatch[2] ?? ''
      if (isForbiddenCssUrl(rawUrl)) {
        return {
          valid: false,
          normalizedCss,
          errorCode: 'CSS_FORBIDDEN_SCRIPT',
          error: 'CSS_FORBIDDEN_SCRIPT'
        }
      }
    }
  }
  // 校验花括号平衡（跳过 CSS 注释 /* ... */ 与单/双引号字符串字面量）
  let depth = 0
  let inComment = false
  let quoteChar: '"' | "'" | null = null
  let escaped = false
  for (let i = 0; i < normalizedCss.length; i++) {
    const ch = normalizedCss[i]
    const next = normalizedCss[i + 1]
    if (inComment) {
      if (ch === '*' && next === '/') {
        inComment = false
        i++
      }
      continue
    }
    if (quoteChar) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === quoteChar) {
        quoteChar = null
      }
      continue
    }
    if (ch === '/' && next === '*') {
      inComment = true
      i++
      continue
    }
    if (ch === '"' || ch === "'") {
      quoteChar = ch
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth < 0) {
        return {
          valid: false,
          normalizedCss,
          errorCode: 'CSS_UNBALANCED_BRACES',
          error: 'CSS_UNBALANCED_BRACES'
        }
      }
    }
  }
  if (depth !== 0 || inComment || quoteChar !== null) {
    return {
      valid: false,
      normalizedCss,
      errorCode: 'CSS_UNBALANCED_BRACES',
      error: 'CSS_UNBALANCED_BRACES'
    }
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
      throw new Error(validation.errorCode || 'CSS_EMPTY')
    }
    const cleanPreset: CustomThemePreset = {
      ...preset,
      name: preset.name.trim() || 'Custom Theme',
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
