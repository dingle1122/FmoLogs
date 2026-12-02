import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const bridgePath = resolve(
  rootDir,
  'node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/Bridge.java'
)

if (!existsSync(bridgePath)) {
  console.log('Capacitor Android Bridge.java not found, skipping WebView minimum version patch.')
  process.exit(0)
}

const EXPECTED_DEFAULT = 'public static final int DEFAULT_ANDROID_WEBVIEW_VERSION = 51;'
const EXPECTED_MINIMUM = 'public static final int MINIMUM_ANDROID_WEBVIEW_VERSION = 51;'

const source = readFileSync(bridgePath, 'utf8')
const next = source
  .replace('public static final int DEFAULT_ANDROID_WEBVIEW_VERSION = 60;', EXPECTED_DEFAULT)
  .replace('public static final int MINIMUM_ANDROID_WEBVIEW_VERSION = 55;', EXPECTED_MINIMUM)

if (!next.includes(EXPECTED_DEFAULT) || !next.includes(EXPECTED_MINIMUM)) {
  throw new Error(
    `Failed to verify Capacitor Android WebView minimum version constants in ${bridgePath}: expected both DEFAULT_ANDROID_WEBVIEW_VERSION and MINIMUM_ANDROID_WEBVIEW_VERSION to be 51;`
  )
}

if (next !== source) {
  writeFileSync(bridgePath, next)
  console.log('Patched Capacitor Android WebView minimum version to 51.')
}
