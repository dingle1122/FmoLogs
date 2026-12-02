import { validateThemeCss } from '@fmologs/app-data'
import { getPlatform } from '@/platform'
// @ts-ignore - legacy JS
import { sanitizeFilename } from './urlUtils'

const ACTIVE_THEME_STYLE_ID = 'fmo-custom-theme-style'

export interface CustomThemePreset {
  id: string
  name: string
  css: string
  createdAt: number
  updatedAt: number
}

export interface ThemeActionResult {
  success: boolean
  message: string
}

export const DEFAULT_THEME_ID = 'default'

function ensureThemeStyleElement(): HTMLStyleElement | null {
  if (typeof document === 'undefined') return null

  let styleEl = document.getElementById(ACTIVE_THEME_STYLE_ID) as HTMLStyleElement | null
  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = ACTIVE_THEME_STYLE_ID
    styleEl.setAttribute('data-theme-style', 'custom')
    document.head.appendChild(styleEl)
  }
  return styleEl
}

export function applyThemeCss(cssText: string): boolean {
  const normalized = normalizeThemeCss(cssText)
  const check = validateThemeCss(normalized)
  if (!check.valid) {
    console.warn('[themeManager] 拒绝应用非法自定义主题 CSS:', check.errorCode || 'INVALID_CSS')
    clearAppliedThemeCss()
    return false
  }

  const styleEl = ensureThemeStyleElement()
  if (!styleEl) return false
  styleEl.textContent = normalized
  return true
}

export function clearAppliedThemeCss() {
  if (typeof document === 'undefined') return
  const styleEl = document.getElementById(ACTIVE_THEME_STYLE_ID)
  if (styleEl) {
    styleEl.remove()
  }
}

export function normalizeThemeCss(cssText: string) {
  return cssText.replace(/^\uFEFF/, '').trim()
}

export function fileNameToThemeName(fileName: string) {
  return (
    fileName
      .replace(/\.css$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim() || '自定义主题'
  )
}

export function buildThemeFileName(themeName: string) {
  const base = themeName.trim().replace(/\s+/g, '-').toLowerCase() || 'custom-theme'
  const safeBase = sanitizeFilename(base, 'custom-theme').replace(/\.css$/i, '') || 'custom-theme'
  return `${safeBase}.css`
}

export async function downloadThemeCss(themeName: string, cssText: string) {
  return await getPlatform().file.saveFile(
    buildThemeFileName(themeName),
    cssText,
    'text/css;charset=utf-8'
  )
}
