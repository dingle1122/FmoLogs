/**
 * PostCSS 构建期 Chrome 51 兼容降级插件：
 * 1. 移除 `@supports (color: color-mix(...))` 增强块（源码已在块外提供 Chrome 51 兜底变量）
 * 2. 将 `inset: 0` 展开为 `top/right/bottom/left`
 * 3. 将 `gap` / `row-gap` / `column-gap` 降级为 Chrome 51 支持的 margin 间距规则，
 *    确保 dist/assets/*.css 通过 scripts/check-chrome51-dist.mjs 零违规门禁。
 */
export function postcssChrome51Compat() {
  return {
    postcssPlugin: 'postcss-chrome51-compat',
    Once(root, { AtRule, Rule, Declaration }) {
      // 1. 移除 @supports (... color-mix ...) 与旧手工 @supports not (gap: ...) 块（由下方统一生成）
      root.walkAtRules('supports', (atRule) => {
        if (/color-mix\(/i.test(atRule.params) || /\bnot\s*\(\s*gap\s*:/i.test(atRule.params)) {
          atRule.remove()
        }
      })

      // 2. 预扫描各选择器的基础 display / flex-direction / flex-wrap，供 @media 覆盖规则参考
      const baseLayoutBySelector = new Map()
      root.walkRules((rule) => {
        if (rule.parent && rule.parent.type === 'atrule') return
        let display = ''
        let flexDirection = ''
        let flexWrap = ''
        rule.walkDecls((decl) => {
          const prop = decl.prop.toLowerCase()
          const val = decl.value.trim().toLowerCase()
          if (prop === 'display') display = val
          else if (prop === 'flex-direction') flexDirection = val
          else if (prop === 'flex-wrap') flexWrap = val
        })
        if (display || flexDirection || flexWrap) {
          for (const sel of rule.selectors) {
            const prev = baseLayoutBySelector.get(sel) || {}
            baseLayoutBySelector.set(sel, {
              display: display || prev.display || '',
              flexDirection: flexDirection || prev.flexDirection || '',
              flexWrap: flexWrap || prev.flexWrap || ''
            })
          }
        }
      })

      // 3. 处理 inset 与 gap/row-gap/column-gap
      const rulesToProcess = []
      root.walkRules((rule) => {
        rulesToProcess.push(rule)
      })

      for (const rule of rulesToProcess) {
        let display = ''
        let flexDirection = ''
        let flexWrap = ''
        let rowGap = null
        let colGap = null
        const gapDecls = []

        rule.walkDecls((decl) => {
          const prop = decl.prop.toLowerCase()
          const val = decl.value.trim()
          if (prop === 'inset') {
            const parts = val.split(/\s+/)
            const [t, r = t, b = t, l = r] = parts
            decl.replaceWith(
              new Declaration({ prop: 'top', value: t }),
              new Declaration({ prop: 'right', value: r }),
              new Declaration({ prop: 'bottom', value: b }),
              new Declaration({ prop: 'left', value: l })
            )
            return
          }
          if (prop === 'padding-inline') {
            const parts = val.split(/\s+/)
            const [start, end = start] = parts
            decl.replaceWith(
              new Declaration({ prop: 'padding-left', value: start }),
              new Declaration({ prop: 'padding-right', value: end })
            )
            return
          }
          if (prop === 'padding-block') {
            const parts = val.split(/\s+/)
            const [start, end = start] = parts
            decl.replaceWith(
              new Declaration({ prop: 'padding-top', value: start }),
              new Declaration({ prop: 'padding-bottom', value: end })
            )
            return
          }
          // 为 Chrome 51 不支持的 dvh / min() / clamp() 自动插入前置静态兜底声明
          if (/\ddvh\b/i.test(val) && !/\bmin\(/i.test(val)) {
            decl.cloneBefore({ value: val.replace(/(\d)dvh\b/gi, '$1vh') })
          } else if (/^min\(/i.test(val) && val.endsWith(')')) {
            const inner = val.slice(4, -1)
            let depth = 0
            let splitIdx = -1
            for (let i = 0; i < inner.length; i++) {
              const ch = inner[i]
              if (ch === '(') depth++
              else if (ch === ')') depth--
              else if (ch === ',' && depth === 0) {
                splitIdx = i
                break
              }
            }
            if (splitIdx !== -1) {
              const secondArg = inner
                .slice(splitIdx + 1)
                .trim()
                .replace(/(\d)dvh\b/gi, '$1vh')
              if (secondArg) {
                decl.cloneBefore({ value: secondArg })
              }
            }
          } else if (/^clamp\(([^,]+),([^,]+),([^)]+)\)$/i.test(val)) {
            const m = /^clamp\(([^,]+),([^,]+),([^)]+)\)$/i.exec(val)
            if (m) {
              decl.cloneBefore({ value: m[3].trim() })
            }
          }
          if (prop === 'display') display = val.toLowerCase()
          else if (prop === 'flex-direction') flexDirection = val.toLowerCase()
          else if (prop === 'flex-wrap') flexWrap = val.toLowerCase()
          else if (prop === 'gap') {
            const parts = val.split(/\s+/)
            rowGap = parts[0]
            colGap = parts[1] ?? parts[0]
            gapDecls.push(decl)
          } else if (prop === 'row-gap') {
            rowGap = val
            gapDecls.push(decl)
          } else if (prop === 'column-gap') {
            colGap = val
            gapDecls.push(decl)
          }
        })

        if (gapDecls.length === 0) continue

        // 继承基础规则中的布局方向信息（针对 @media 覆盖场景）
        if (!display || !flexDirection || !flexWrap) {
          const firstBase = baseLayoutBySelector.get(rule.selectors[0])
          if (firstBase) {
            display = display || firstBase.display
            flexDirection = flexDirection || firstBase.flexDirection
            flexWrap = flexWrap || firstBase.flexWrap
          }
        }

        // 保留原生 gap 供现代浏览器精确渲染；仅为不支持 gap 的 Chrome 51 生成 @supports not (gap: 1px) 降级规则
        const isZero = (v) => !v || /^0(?:px|rem|em|%)?$/.test(v)
        const halfCssLength = (v) => {
          const m = /^(\d*\.?\d+)(px|rem|em|%)$/i.exec(v)
          if (m) {
            const half = Number((parseFloat(m[1]) / 2).toFixed(4))
            return `${half}${m[2]}`
          }
          return `calc(${v} / 2)`
        }
        const isColumn = flexDirection === 'column' || flexDirection === 'column-reverse'
        const isWrap = flexWrap === 'wrap' || flexWrap === 'wrap-reverse'
        const isGrid = display === 'grid' || display === 'inline-grid'

        let childRule = null
        if (isColumn && !isWrap && !isGrid) {
          if (!isZero(rowGap)) {
            childRule = new Rule({
              selector: rule.selectors.map((s) => `${s} > * + *`).join(', ')
            })
            childRule.append(
              new Declaration({
                prop: flexDirection === 'column-reverse' ? 'margin-bottom' : 'margin-top',
                value: rowGap
              })
            )
          }
        } else if (isWrap || isGrid) {
          childRule = new Rule({
            selector: rule.selectors.map((s) => `${s} > *`).join(', ')
          })
          if (!isZero(colGap)) {
            childRule.append(new Declaration({ prop: 'margin-right', value: colGap }))
          }
          if (!isZero(rowGap)) {
            if (isWrap && !isGrid) {
              // 对 flex-wrap 使用上下对称半间距，避免 align-items: center 时子项整体偏上
              const halfRow = halfCssLength(rowGap)
              childRule.append(new Declaration({ prop: 'margin-top', value: halfRow }))
              childRule.append(new Declaration({ prop: 'margin-bottom', value: halfRow }))
            } else {
              childRule.append(new Declaration({ prop: 'margin-bottom', value: rowGap }))
            }
          }
        } else {
          // 默认水平 flex（row / row-reverse）
          if (!isZero(colGap)) {
            childRule = new Rule({
              selector: rule.selectors.map((s) => `${s} > * + *`).join(', ')
            })
            childRule.append(
              new Declaration({
                prop: flexDirection === 'row-reverse' ? 'margin-right' : 'margin-left',
                value: colGap
              })
            )
          }
        }

        if (childRule && childRule.nodes.length > 0) {
          const supportsGuard = new AtRule({
            name: 'supports',
            params: 'not (gap: 1px)'
          })
          supportsGuard.append(childRule)
          rule.after(supportsGuard)
        }
      }
    }
  }
}

postcssChrome51Compat.postcss = true
