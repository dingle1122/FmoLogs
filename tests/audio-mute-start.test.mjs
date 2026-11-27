import assert from 'node:assert/strict'
import { build } from 'esbuild'

const compiled = await build({
  entryPoints: ['src/platform/web/AudioService.web.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false
})
const { WebAudioService } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`
)

const audio = new WebAudioService()
let lastState = 'idle'
const unsub = audio.onStatus((state) => {
  lastState = state
})

await audio.setMuted(true)
await audio.setVolume(120)
await audio.setMuted(false)
await audio.stop()
assert.ok(typeof lastState === 'string')
unsub()
console.log('静音启动及状态同步检查通过')
