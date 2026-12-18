import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backgroundModePath = resolve(
  rootDir,
  'node_modules/@anuradev/capacitor-background-mode/android/src/main/java/ar/com/anura/plugins/backgroundmode/BackgroundMode.java'
)

if (!existsSync(backgroundModePath)) {
  console.log('Capacitor BackgroundMode.java not found, skipping killProcess patch.')
  process.exit(0)
}

const ORIGINAL_ON_DESTROY = [
  '    public void onDestroy() {',
  '        stopService();',
  '        android.os.Process.killProcess(android.os.Process.myPid());',
  '    }'
].join('\n')

const PATCHED_ON_DESTROY = [
  '    public void onDestroy() {',
  '        stopService();',
  '        releaseWakeLock();',
  '    }'
].join('\n')

const source = readFileSync(backgroundModePath, 'utf8')
const next = source.replace(ORIGINAL_ON_DESTROY, PATCHED_ON_DESTROY)

if (
  !next.includes(PATCHED_ON_DESTROY) ||
  next.includes('Process.killProcess(android.os.Process.myPid())')
) {
  throw new Error(
    `Failed to verify BackgroundMode.onDestroy patch in ${backgroundModePath}: expected killProcess removal.`
  )
}

if (next !== source) {
  writeFileSync(backgroundModePath, next)
  console.log('Patched Capacitor BackgroundMode.onDestroy to remove killProcess.')
}
