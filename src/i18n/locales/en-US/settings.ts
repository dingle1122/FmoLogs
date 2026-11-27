import type { MessageSchema } from '../../types'

export const settings: MessageSchema['settings'] = {
  title: 'Settings',
  sections: {
    sources: 'Data Sources',
    fmoAddress: 'FMO Servers',
    navigation: 'Menu Order & Visibility',
    language: 'Language',
    audio: 'Audio Settings',
    update: 'App Update',
    theme: 'Themes',
    data: 'Data Management'
  },
  language: {
    label: 'Display Language',
    auto: 'Follow System',
    zhCN: '简体中文',
    enUS: 'English'
  },
  navigation: {
    hint: 'Customize bottom bar and quick menu order; new features appear automatically',
    resetDefault: 'Reset Default Order',
    quickNavTitle: 'Navigation'
  },
  audio: {
    volume: 'Playback Volume'
  },
  theme: {
    subtitle:
      'Upload a CSS theme file or import via URL. Saved themes appear below and can be activated anytime.',
    upload: 'Upload Theme',
    restoreDefault: 'Reset Default',
    showExample: 'Show Sample',
    hideExample: 'Hide Sample',
    importUrl: 'Import URL',
    importing: 'Importing',
    urlNamePlaceholder: 'Theme name (optional)',
    exampleTitle: 'Default Theme Sample',
    copyExample: 'Copy Sample',
    copied: 'Copied',
    downloadExample: 'Download Sample',
    downloadGuide: 'Download Guide'
  }
}
