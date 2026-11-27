export const settings = {
  title: 'Settings',
  sections: {
    sources: 'Data Sources',
    navigation: 'Navigation Order & Visibility',
    language: 'Language',
    theme: 'Theme',
    data: 'Backup & Migration'
  },
  language: {
    label: 'Display Language',
    auto: 'Follow System',
    zhCN: '简体中文',
    enUS: 'English'
  },
  navigation: {
    hint: 'Customize bottom bar and quick menu order. New items are appended automatically.',
    resetDefault: 'Reset Default Order'
  }
} as const
