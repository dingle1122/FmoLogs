import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

function printUsage() {
  console.log(`用法:
  node scripts/bump-version.mjs <version|patch|minor|major> [--dry-run]
  node scripts/bump-version.mjs --check

示例:
  npm run version:bump -- 2.0.2
  npm run version:bump -- patch
  npm run version:bump -- minor --dry-run
  npm run version:check`)
}

function getWorkspacePackageDirs() {
  const packagesDir = path.join(ROOT, 'packages')
  if (!fs.existsSync(packagesDir)) return []
  return fs
    .readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`)
    .filter((relDir) => fs.existsSync(path.join(ROOT, relDir, 'package.json')))
    .sort()
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'))
}

function computeNextVersion(current, arg) {
  if (SEMVER_RE.test(arg)) return arg
  const match = current.match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!match) {
    throw new Error(`无法解析当前版本号: ${current}`)
  }
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (arg === 'major') return `${major + 1}.0.0`
  if (arg === 'minor') return `${major}.${minor + 1}.0`
  if (arg === 'patch') return `${major}.${minor}.${patch + 1}`
  throw new Error(`无效的版本参数 "${arg}"，请传入合法 SemVer 或 patch/minor/major`)
}

function computeAndroidVersionCode(version) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!match) return null
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3])
}

function readCargoTomlVersion(content) {
  const match = content.match(/(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m)
  return match ? match[2] : null
}

function replaceCargoTomlVersion(content, nextVersion) {
  let replaced = false
  const updated = content.replace(
    /(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m,
    (_full, prefix, _old, suffix) => {
      replaced = true
      return `${prefix}${nextVersion}${suffix}`
    }
  )
  if (!replaced) throw new Error('未能定位 src-tauri/Cargo.toml 中的 [package] version')
  return updated
}

function readCargoLockVersion(content, pkgName) {
  const re = new RegExp(
    `(\\[\\[package\\]\\]\\r?\\nname = "${pkgName}"\\r?\\nversion = ")([^"]+)(")`
  )
  const match = content.match(re)
  return match ? match[2] : null
}

function replaceCargoLockVersion(content, pkgName, nextVersion) {
  const re = new RegExp(
    `(\\[\\[package\\]\\]\\r?\\nname = "${pkgName}"\\r?\\nversion = ")([^"]+)(")`
  )
  let replaced = false
  const updated = content.replace(re, (_full, prefix, _old, suffix) => {
    replaced = true
    return `${prefix}${nextVersion}${suffix}`
  })
  if (!replaced) throw new Error(`未能定位 src-tauri/Cargo.lock 中的 package "${pkgName}" version`)
  return updated
}

function updateJsonVersion(relPath, nextVersion, dryRun) {
  const absPath = path.join(ROOT, relPath)
  const raw = fs.readFileSync(absPath, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const parsed = JSON.parse(raw)
  const prev = parsed.version
  if (prev === nextVersion) return { relPath, prev, changed: false }
  parsed.version = nextVersion
  const nextRaw = `${JSON.stringify(parsed, null, 2).replace(/\n/g, eol)}${eol}`
  if (!dryRun) fs.writeFileSync(absPath, nextRaw, 'utf8')
  return { relPath, prev, changed: true }
}

function updatePackageLock(workspaceDirs, nextVersion, dryRun) {
  const relPath = 'package-lock.json'
  const absPath = path.join(ROOT, relPath)
  if (!fs.existsSync(absPath)) return null
  const raw = fs.readFileSync(absPath, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const parsed = JSON.parse(raw)
  const prev = parsed.version
  let changed = false

  if (parsed.version !== nextVersion) {
    parsed.version = nextVersion
    changed = true
  }
  if (parsed.packages && parsed.packages[''] && parsed.packages[''].version !== nextVersion) {
    parsed.packages[''].version = nextVersion
    changed = true
  }
  for (const dir of workspaceDirs) {
    if (parsed.packages && parsed.packages[dir] && parsed.packages[dir].version !== nextVersion) {
      parsed.packages[dir].version = nextVersion
      changed = true
    }
  }

  if (changed && !dryRun) {
    const nextRaw = `${JSON.stringify(parsed, null, 2).replace(/\n/g, eol)}${eol}`
    fs.writeFileSync(absPath, nextRaw, 'utf8')
  }
  return { relPath, prev, changed }
}

function collectCurrentVersions(workspaceDirs) {
  const entries = []
  const rootPkg = readJson('package.json')
  entries.push({ target: 'package.json', version: rootPkg.version })

  for (const dir of workspaceDirs) {
    const pkgPath = `${dir}/package.json`
    entries.push({ target: pkgPath, version: readJson(pkgPath).version })
  }

  if (fs.existsSync(path.join(ROOT, 'package-lock.json'))) {
    const lock = readJson('package-lock.json')
    entries.push({ target: 'package-lock.json (root)', version: lock.version })
    if (lock.packages?.['']) {
      entries.push({
        target: 'package-lock.json (packages[""])',
        version: lock.packages[''].version
      })
    }
    for (const dir of workspaceDirs) {
      if (lock.packages?.[dir]) {
        entries.push({
          target: `package-lock.json (packages["${dir}"])`,
          version: lock.packages[dir].version
        })
      }
    }
  }

  const cargoTomlPath = path.join(ROOT, 'src-tauri/Cargo.toml')
  if (fs.existsSync(cargoTomlPath)) {
    const cargoToml = fs.readFileSync(cargoTomlPath, 'utf8')
    entries.push({ target: 'src-tauri/Cargo.toml', version: readCargoTomlVersion(cargoToml) })
  }

  const cargoLockPath = path.join(ROOT, 'src-tauri/Cargo.lock')
  if (fs.existsSync(cargoLockPath)) {
    const cargoLock = fs.readFileSync(cargoLockPath, 'utf8')
    entries.push({
      target: 'src-tauri/Cargo.lock (fmologs)',
      version: readCargoLockVersion(cargoLock, 'fmologs')
    })
  }

  return entries
}

function main() {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printUsage()
    process.exit(args.length === 0 ? 1 : 0)
  }

  const workspaceDirs = getWorkspacePackageDirs()

  if (args.includes('--check')) {
    const entries = collectCurrentVersions(workspaceDirs)
    const expected = entries[0]?.version
    const mismatched = entries.filter((e) => e.version !== expected)
    if (mismatched.length > 0) {
      console.error(`版本号不一致（基准 package.json = ${expected}）：`)
      for (const item of entries) {
        const mark = item.version === expected ? '✓' : '✗'
        console.error(`  ${mark} ${item.target}: ${item.version}`)
      }
      process.exit(1)
    }
    console.log(`版本号一致: ${expected}（共检查 ${entries.length} 处）`)
    return
  }

  const dryRun = args.includes('--dry-run')
  const targetArg = args.find((a) => !a.startsWith('--'))
  if (!targetArg) {
    printUsage()
    process.exit(1)
  }

  const rootPkg = readJson('package.json')
  const nextVersion = computeNextVersion(rootPkg.version, targetArg)
  const results = []

  results.push(updateJsonVersion('package.json', nextVersion, dryRun))
  for (const dir of workspaceDirs) {
    results.push(updateJsonVersion(`${dir}/package.json`, nextVersion, dryRun))
  }
  const lockRes = updatePackageLock(workspaceDirs, nextVersion, dryRun)
  if (lockRes) results.push(lockRes)

  const cargoTomlRel = 'src-tauri/Cargo.toml'
  const cargoTomlAbs = path.join(ROOT, cargoTomlRel)
  if (fs.existsSync(cargoTomlAbs)) {
    const raw = fs.readFileSync(cargoTomlAbs, 'utf8')
    const prev = readCargoTomlVersion(raw)
    const changed = prev !== nextVersion
    if (changed && !dryRun) {
      fs.writeFileSync(cargoTomlAbs, replaceCargoTomlVersion(raw, nextVersion), 'utf8')
    }
    results.push({ relPath: cargoTomlRel, prev, changed })
  }

  const cargoLockRel = 'src-tauri/Cargo.lock'
  const cargoLockAbs = path.join(ROOT, cargoLockRel)
  if (fs.existsSync(cargoLockAbs)) {
    const raw = fs.readFileSync(cargoLockAbs, 'utf8')
    const prev = readCargoLockVersion(raw, 'fmologs')
    const changed = prev !== nextVersion
    if (changed && !dryRun) {
      fs.writeFileSync(cargoLockAbs, replaceCargoLockVersion(raw, 'fmologs', nextVersion), 'utf8')
    }
    results.push({ relPath: cargoLockRel, prev, changed })
  }

  const versionCode = computeAndroidVersionCode(nextVersion)
  const prefix = dryRun ? '[dry-run] ' : ''
  console.log(
    `${prefix}版本号同步完成: ${rootPkg.version} -> ${nextVersion}${versionCode ? ` (Android versionCode: ${versionCode})` : ''}`
  )
  for (const r of results) {
    const status = r.changed ? `${r.prev} -> ${nextVersion}` : `未变更 (${r.prev})`
    console.log(`  - ${r.relPath}: ${status}`)
  }
}

main()
