export const settings = {
  title: '设置',
  sections: {
    sources: '数据源管理',
    navigation: '菜单排序与显隐',
    language: '界面语言',
    theme: '主题设置',
    data: '数据备份与迁移'
  },
  language: {
    label: '显示语言',
    auto: '跟随系统',
    zhCN: '简体中文',
    enUS: 'English'
  },
  navigation: {
    hint: '自定义底部栏与快捷菜单顺序，新增功能会自动补齐',
    resetDefault: '恢复默认排序'
  }
} as const
