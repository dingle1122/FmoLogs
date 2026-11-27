import { DEFAULT_THEME_ID, type CustomThemePreset } from '@fmologs/app-data'
import { getBridge } from '@/bridge'

const ACTIVE_THEME_STYLE_ID = 'fmo-custom-theme-style'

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

export function applyThemeCss(cssText: string): void {
  const styleEl = ensureThemeStyleElement()
  if (!styleEl) return
  styleEl.textContent = cssText
}

export function clearAppliedThemeCss(): void {
  if (typeof document === 'undefined') return
  const styleEl = document.getElementById(ACTIVE_THEME_STYLE_ID)
  if (styleEl) {
    styleEl.remove()
  }
}

export function applyActiveTheme(themes: CustomThemePreset[], activeThemeId: string): void {
  if (!activeThemeId || activeThemeId === DEFAULT_THEME_ID) {
    clearAppliedThemeCss()
    return
  }
  const preset = themes.find((t) => t.id === activeThemeId)
  if (!preset) {
    clearAppliedThemeCss()
    return
  }
  applyThemeCss(preset.css)
}

export function fileNameToThemeName(fileName: string): string {
  return (
    fileName
      .replace(/\.css$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim() || 'Custom Theme'
  )
}

export function buildThemeFileName(themeName: string): string {
  return `${themeName.trim().replace(/\s+/g, '-').toLowerCase() || 'custom-theme'}.css`
}

export async function downloadThemeCss(themeName: string, cssText: string): Promise<void> {
  const filename = buildThemeFileName(themeName)
  await getBridge().engine.hooks.saveFile(filename, cssText, 'text/css;charset=utf-8')
}
