/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts,tsx,js}'],
  corePlugins: {
    preflight: false,
    backgroundOpacity: false,
    textOpacity: false,
    borderOpacity: false,
    divideOpacity: false,
    placeholderOpacity: false,
    ringOpacity: false,
    gap: false
  },
  theme: {
    extend: {
      ringColor: {
        DEFAULT: 'rgba(59, 130, 246, 0.5)'
      },
      colors: {
        brand: {
          primary: 'var(--theme-accent-primary)',
          hover: 'var(--theme-accent-primary-hover)',
          soft: 'var(--theme-accent-primary-soft)',
          strong: 'var(--theme-accent-primary-strong)',
          success: 'var(--theme-success)',
          warning: 'var(--theme-warning)',
          danger: 'var(--theme-danger)'
        },
        surface: {
          page: 'var(--theme-surface-page)',
          container: 'var(--theme-surface-container)',
          header: 'var(--theme-surface-header)',
          card: 'var(--theme-surface-card)',
          input: 'var(--theme-surface-input)',
          subtle: 'var(--theme-surface-subtle)',
          hover: 'var(--theme-surface-hover)'
        },
        ink: {
          primary: 'var(--theme-text-primary)',
          secondary: 'var(--theme-text-secondary)',
          muted: 'var(--theme-text-muted)',
          disabled: 'var(--theme-text-disabled)',
          inverse: 'var(--theme-text-inverse)'
        },
        line: {
          DEFAULT: 'var(--theme-border-default)',
          subtle: 'var(--theme-border-subtle)',
          muted: 'var(--theme-border-muted)',
          strong: 'var(--theme-border-strong)'
        }
      },
      fontFamily: {
        sans: ["'MixedFont'", "'SourceHanSansSC'", 'system-ui', 'sans-serif'],
        mono: ["'IntelOneMono'", 'ui-monospace', 'SFMono-Regular', 'monospace']
      }
    }
  },
  plugins: []
}
