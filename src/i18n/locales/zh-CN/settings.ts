export const settings = {
  title: '设置',
  sections: {
    sources: '数据源管理',
    fmoAddress: 'FMO地址',
    navigation: '菜单排序与显隐',
    language: '界面语言',
    audio: '播放设置',
    update: '应用更新',
    theme: '主题设置',
    data: '数据管理'
  },
  language: {
    label: '显示语言',
    auto: '跟随系统',
    zhCN: '简体中文',
    enUS: 'English'
  },
  navigation: {
    hint: '自定义底部栏与快捷菜单顺序，新增功能会自动补齐',
    resetDefault: '恢复默认排序',
    quickNavTitle: '页面导航'
  },
  audio: {
    volume: '播放音量'
  },
  theme: {
    subtitle:
      '你可以上传主题文件，也可以粘贴主题链接导入。导入后的主题会保存在这里，想换哪一个就点“启用”。',
    upload: '上传主题',
    restoreDefault: '恢复默认',
    showExample: '查看示例',
    hideExample: '隐藏示例',
    importUrl: '导入链接',
    importing: '导入中',
    urlNamePlaceholder: '主题名称（可选）',
    exampleTitle: '默认主题开发示例',
    copyExample: '复制示例',
    copied: '已复制',
    downloadExample: '下载示例',
    downloadGuide: '下载开发文档'
  }
} as const
