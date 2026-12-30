import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { assetTrail } from '../src/vite.js'

const root = fileURLToPath(new URL('../examples/', import.meta.url))
const broken = join(root, 'broken')

function fixture(t, html, entry = 'index.html') {
  const dir = mkdtempSync(join(tmpdir(), 'assettrail vite '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, entry), html)
  return dir
}

// Exercise the Rollup hook contract without requiring a particular Vite version.
function build(options, config = {}) {
  const plugin = assetTrail(options)
  plugin.configResolved({ root, build: { outDir: 'fixed' }, ...config })
  const warnings = []
  const context = {
    warn(message) { warnings.push(message) },
    error(message) { throw new Error(message) }
  }
  return {
    plugin, context, warnings,
    write(dir) { return plugin.writeBundle.call(context, { dir }) },
    close(error) { return plugin.closeBundle.handler.call(context, error) }
  }
}

test('Vite checks the final folder after all writes and earlier close hooks', async t => {
  const dir = fixture(t, '<img src="./late.svg">')
  const run = build()
  assert.equal(run.plugin.apply, 'build')
  assert.equal(run.plugin.closeBundle.order, 'post')
  assert.equal(run.plugin.closeBundle.sequential, true)
  run.write(dir)
  writeFileSync(join(dir, 'late.svg'), '<svg/>')
  await run.close()
  assert.deepEqual(run.warnings, [])
})

test('Vite reports the actual output directory, location, chain and correction', async () => {
  const run = build({ lang: 'zh' })
  run.write() // Use the Vite root + configured outDir when no override is given.
  run.write(broken)
  await assert.rejects(run.close(), error => {
    assert.match(error.message, /AssetTrail \[broken\]/)
    assert.match(error.message, /\[case-mismatch\] 文件名大小写不一致/)
    assert.match(error.message, /styles\/theme\.css:6:\d+/)
    assert.match(error.message, /建议改为 \.\.\/art\/grid\.svg/)
    assert.match(error.message, /index\.html → scripts\/main\.js → models\/peak\.gltf/)
    return true
  })
})

test('Vite ignores failed builds, unwritten output, workers and SSR', async () => {
  for (const config of [{ isWorker: true }, { build: { ssr: 'server.js' } }, { build: { write: false } }]) {
    const run = build({}, config)
    run.write(broken)
    await run.close()
  }
  const run = build()
  await run.close()
  run.write(broken)
  await run.close(new Error('build already failed'))
  await run.close()
  assert.deepEqual(run.warnings, [])
})

test('concurrent environments do not flush or mix each other’s outputs', async () => {
  const run = build()
  const client = { name: 'client', config: { consumer: 'client' } }
  run.context.environment = client
  run.write(broken)
  run.context.environment = { name: 'backend', config: { consumer: 'server' } }
  run.write(broken)
  await run.close()
  run.context.environment = client
  await assert.rejects(run.close(), /missing-file/)
})

test('Vite deduplicates output formats and only fails on warnings in strict mode', async t => {
  const dir = fixture(t, '<script type="module">import "three"</script>')
  const run = build()
  run.write(dir)
  run.write(dir)
  await run.close()
  await run.close()
  assert.equal(run.warnings.length, 1)
  assert.match(run.warnings[0], /bare-import/)
  const strict = build({ strict: true })
  strict.write(dir)
  await assert.rejects(strict.close(), /bare-import/)
})

test('Vite forwards entry, mount mode and offline settings', async t => {
  const entry = 'game.html'
  const dir = fixture(t, '<img src="/icon.svg"><script src="https://sdk.example.invalid/game.js"></script>', entry)
  writeFileSync(join(dir, 'icon.svg'), '<svg/>')
  const run = build({ entry, mode: 'root' })
  run.write(dir)
  await run.close()
  const offline = build({ entry, mode: 'root', offline: true })
  offline.write(dir)
  await assert.rejects(offline.close(), /remote-url/)
  const subpath = build({ entry })
  subpath.write(dir)
  await assert.rejects(subpath.close(), /outside-root/)
})

test('Vite limits output and omits credentials, signed paths, queries and control characters', async t => {
  const dir = fixture(t,
    '<script src="https://user:secret@example.invalid/private-key/game.js?token=secret"></script>' +
    '<img src="/icon.svg?token=secret#private">' +
    '<img src="&#27;[31m&#10;::error::&#x202e;missing.svg">' +
    '<img src="' + 'x'.repeat(5000) + '">' +
    '<img src="gone.svg">'.repeat(25))
  writeFileSync(join(dir, 'icon.svg'), '<svg/>')
  const run = build({ offline: true })
  run.write(dir)
  await assert.rejects(run.close(), error => {
    assert.match(error.message, /https:\/\/example\.invalid/)
    assert.match(error.message, /Try \.\/icon\.svg/)
    assert.doesNotMatch(error.message, /secret|private|token|::error::|\x1b|\u202e/)
    assert.match(error.message, /more findings/)
    assert.ok(error.message.length < 4000)
    return true
  })
})

test('Vite checks the expected deployment independently of its own base setting', async t => {
  const dir = fixture(t, '<script type="module" src="/june/game.js?v=secret#fragment"></script>')
  writeFileSync(join(dir, 'game.js'), 'export const score = 0')
  const config = { base: '/june/' }
  const match = build({ base: '/june/' }, config)
  match.write(dir)
  await match.close()
  const mismatch = build({ base: 'https://site.example/junior/', lang: 'zh' }, config)
  mismatch.write(dir)
  await assert.rejects(mismatch.close(), error => {
    assert.match(error.message, /outside-root/)
    assert.match(error.message, /请求地址\s+https:\/\/site\.example\/june\/game\.js/)
    assert.match(error.message, /预期地址\s+https:\/\/site\.example\/junior\/game\.js/)
    assert.doesNotMatch(error.message, /secret|fragment/)
    return true
  })
  const portable = build({}, config)
  portable.write(dir)
  await assert.rejects(portable.close(), /outside-root/)
})

test('Vite rejects simultaneous mode and base options', async () => {
  const run = build({ mode: 'root', base: '/june/' })
  run.write()
  await assert.rejects(run.close(), /base.*mode|mode.*base/i)
})
