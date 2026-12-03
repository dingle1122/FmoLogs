#!/usr/bin/env node
/**
 * 构建产物 Chrome 51 兼容性自动扫描门禁。
 *
 * 检查范围：
 * 1. dist/assets/*.css：禁止 Chrome 51 不支持的现代 CSS 语法（rgb(... / ...)、:where()、:is()、color-mix() 等）
 * 2. dist/assets/*-legacy-*.js：验证 legacy chunk 必须存在且无 ES2020+ 残留语法（可选链 ?.、空值合并 ??、逻辑赋值等）
 */
import fs from 'node:fs'
import path from 'node:path'

const distDir = path.resolve(process.cwd(), 'dist')
const assetsDir = path.join(distDir, 'assets')

if (!fs.existsSync(distDir) || !fs.existsSync(assetsDir)) {
  console.error('[check-chrome51-dist] 未找到 dist/assets 目录，请先执行 npm run build')
  process.exit(1)
}

const files = fs.readdirSync(assetsDir)
const cssFiles = files.filter((f) => f.endsWith('.css'))
const legacyJsFiles = files.filter((f) => f.includes('-legacy-') && f.endsWith('.js'))

const errors = []

// 1. 校验必须生成了 legacy chunk
if (legacyJsFiles.length === 0) {
  errors.push('未在 dist/assets 中找到 *-legacy-*.js，请确认 @vitejs/plugin-legacy 配置正常')
}

// 2. CSS 兼容性检查
const forbiddenCssPatterns = [
  {
    name: 'CSS Color 4 slash alpha (rgb/rgba/hsl with /)',
    regex: /\b(?:rgb|rgba|hsl|hsla)\([^)]*\/[^)]*\)/g
  },
  { name: ':where() selector', regex: /:where\(/g },
  { name: ':is() selector', regex: /:is\(/g },
  { name: 'color-mix()', regex: /color-mix\(/g },
  { name: 'oklch()/oklab()', regex: /\b(?:oklch|oklab)\(/g },
  { name: '@layer rule', regex: /@layer\b/g }
]

const nonZeroGapRegex = /(?<![a-z-])(?:row-|column-)?gap\s*:\s*(?!0(?:px|rem|em|%)?[;}])/g
const supportsNotGapRegex = /@supports\s+not\s*\(\s*gap\s*:\s*1px\s*\)/

for (const file of cssFiles) {
  const fullPath = path.join(assetsDir, file)
  const content = fs.readFileSync(fullPath, 'utf8')
  for (const rule of forbiddenCssPatterns) {
    rule.regex.lastIndex = 0
    const match = rule.regex.exec(content)
    if (match) {
      const snippet = content.slice(Math.max(0, match.index - 20), match.index + 60)
      errors.push(`[CSS] ${file} 命中 Chrome 51 不兼容语法 "${rule.name}": ${snippet}`)
    }
  }
  nonZeroGapRegex.lastIndex = 0
  if (nonZeroGapRegex.test(content) && !supportsNotGapRegex.test(content)) {
    errors.push(`[CSS] ${file} 存在非零 gap 声明但缺少 @supports not (gap: 1px) Chrome 51 降级规则`)
  }
}

// 3. Legacy JS 兼容性检查（剥离字符串、注释和正则字面量后扫描现代操作符残留）
function stripStringsCommentsAndRegex(code) {
  let out = ''
  let i = 0
  let lastSigChar = ''
  const len = code.length
  const regexPrevChars = new Set([
    '=',
    '(',
    '[',
    ',',
    ':',
    ';',
    '!',
    '&',
    '|',
    '?',
    '{',
    '}',
    '~',
    '+',
    '-',
    '*',
    '%',
    '^',
    '<',
    '>'
  ])

  while (i < len) {
    const ch = code[i]
    const next = code[i + 1]
    // 单行注释
    if (ch === '/' && next === '/') {
      i += 2
      while (i < len && code[i] !== '\n') i++
      continue
    }
    // 多行注释
    if (ch === '/' && next === '*') {
      i += 2
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++
      i += 2
      continue
    }
    // 正则字面量
    if (ch === '/' && (lastSigChar === '' || regexPrevChars.has(lastSigChar))) {
      out += ' '
      i++
      let inClass = false
      while (i < len) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === '[') {
          inClass = true
        } else if (code[i] === ']') {
          inClass = false
        } else if (code[i] === '/' && !inClass) {
          i++
          while (i < len && /[a-z]/i.test(code[i])) i++
          break
        } else if (code[i] === '\n') {
          break
        }
        i++
      }
      lastSigChar = '/'
      continue
    }
    // 字符串字面量（单引号/双引号）
    if (ch === '"' || ch === "'") {
      const quote = ch
      out += ' '
      i++
      while (i < len) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === quote) {
          i++
          break
        }
        i++
      }
      lastSigChar = quote
      continue
    }
    // 模板字符串：剥离纯文本段，但保留 ${...} 表达式供语法扫描
    if (ch === '`') {
      out += ' '
      i++
      let templateDepth = 1
      const exprBraceStack = []
      while (i < len && templateDepth > 0) {
        if (exprBraceStack.length === 0) {
          if (code[i] === '\\') {
            i += 2
            continue
          }
          if (code[i] === '`') {
            templateDepth--
            i++
            continue
          }
          if (code[i] === '$' && code[i + 1] === '{') {
            out += ' '
            exprBraceStack.push(1)
            i += 2
            continue
          }
          i++
        } else {
          const c = code[i]
          if (c === '"' || c === "'") {
            const q = c
            out += ' '
            i++
            while (i < len) {
              if (code[i] === '\\') {
                i += 2
                continue
              }
              if (code[i] === q) {
                i++
                break
              }
              i++
            }
            continue
          }
          if (c === '{') {
            exprBraceStack[exprBraceStack.length - 1]++
            out += c
            i++
            continue
          }
          if (c === '}') {
            exprBraceStack[exprBraceStack.length - 1]--
            if (exprBraceStack[exprBraceStack.length - 1] === 0) {
              exprBraceStack.pop()
              out += ' '
            } else {
              out += c
            }
            i++
            continue
          }
          out += c
          i++
        }
      }
      lastSigChar = '`'
      continue
    }
    out += ch
    if (!/\s/.test(ch)) {
      lastSigChar = ch
    }
    i++
  }
  return out
}

const forbiddenLegacyJsPatterns = [
  { name: 'Nullish coalescing (??)', regex: /\?\?(?!=)/g },
  { name: 'Logical assignment (??= / ||= / &&=)', regex: /(?:\?\?=|\|\|=|&&=)/g },
  { name: 'Optional chaining (?.)', regex: /\?\.(?!\d)/g }
]

// 4. Tauri CSP 安全检查：业务产物禁止包含 new Function / eval（排除 vendor 与 polyfills）
const forbiddenCspPatterns = [
  { name: 'Dynamic eval() (violates Tauri CSP)', regex: /\beval\s*\(/g },
  { name: 'new Function() (violates Tauri CSP)', regex: /\bnew\s+Function\s*\(/g }
]

const appJsFiles = files.filter(
  (f) => f.endsWith('.js') && !f.startsWith('polyfills-') && !f.startsWith('vendor-')
)

for (const file of appJsFiles) {
  const fullPath = path.join(assetsDir, file)
  const raw = fs.readFileSync(fullPath, 'utf8')
  const stripped = stripStringsCommentsAndRegex(raw)
  for (const rule of forbiddenCspPatterns) {
    rule.regex.lastIndex = 0
    const match = rule.regex.exec(stripped)
    if (match) {
      const snippet = stripped.slice(Math.max(0, match.index - 20), match.index + 40)
      errors.push(`[CSP] ${file} 命中禁用动态执行语法 "${rule.name}": ${snippet}`)
    }
  }
}

for (const file of legacyJsFiles) {
  // polyfills-legacy 由 plugin-legacy 生成，跳过自身检测
  if (file.startsWith('polyfills-legacy-')) continue
  const fullPath = path.join(assetsDir, file)
  const raw = fs.readFileSync(fullPath, 'utf8')
  const stripped = stripStringsCommentsAndRegex(raw)
  for (const rule of forbiddenLegacyJsPatterns) {
    rule.regex.lastIndex = 0
    const match = rule.regex.exec(stripped)
    if (match) {
      const snippet = stripped.slice(Math.max(0, match.index - 20), match.index + 40)
      errors.push(`[JS] ${file} 命中 Chrome 51 不兼容语法 "${rule.name}": ${snippet}`)
    }
  }
}

if (errors.length > 0) {
  console.error('[check-chrome51-dist] 检测到 Chrome 51 兼容性违规：')
  for (const err of errors) {
    console.error('  -', err)
  }
  process.exit(1)
}

console.log(
  `[check-chrome51-dist] 检查通过：扫描 ${cssFiles.length} 个 CSS 文件、${legacyJsFiles.length} 个 Legacy JS 文件，0 违规。`
)
