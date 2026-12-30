import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'

const cli = fileURLToPath(new URL('../bin/assettrail.js', import.meta.url))
const fixed = fileURLToPath(new URL('../examples/fixed/', import.meta.url))
const broken = fileURLToPath(new URL('../examples/broken/', import.meta.url))

function run(expected, ...args) {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8', timeout: 30_000
  })
  if (error) throw error
  assert.equal(status, expected, `assettrail ${args.join(' ')}\n${stderr}\n${stdout}`)
  if (expected === 2) {
    assert.equal(stdout, '')
    assert.match(stderr, /^AssetTrail: /)
    return stderr
  }
  assert.equal(stderr, '')
  return stdout
}

const report = (expected, ...args) => JSON.parse(run(expected, '--json', ...args))

function tempFile(t, name) {
  const dir = mkdtempSync(join(tmpdir(), 'assettrail CLI '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, name)
}

function pack(t, files) {
  const zip = tempFile(t, 'web game.zip')
  writeFileSync(zip, zipSync(files))
  return zip
}

function contents(dir, prefix = '', files = {}) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    const name = prefix + entry.name
    if (entry.isDirectory()) contents(path, name + '/', files)
    else files[name] = readFileSync(path)
  }
  return files
}

test('the fixed example passes strict offline checks in a folder or ZIP', t => {
  const args = ['--strict', '--offline']
  const clean = report(0, fixed, ...args)
  assert.equal(clean.schemaVersion, 1)
  assert.equal(clean.offline, true)
  assert.equal(clean.summary.references, 6)
  assert.deepEqual(clean.issues, [])
  assert.deepEqual(report(0, pack(t, contents(fixed)), ...args), clean)
})

test('the broken build has identical findings in JSON regardless of input or language', t => {
  const result = report(1, broken)
  assert.deepEqual(report(1, pack(t, contents(broken)), '--lang', 'zh'), result)
  assert.equal(result.mode, 'subpath')
  assert.equal(result.summary.errors, 3)
  const byCode = Object.fromEntries(result.issues.map(issue => [issue.code, issue]))
  assert.equal(byCode['outside-root'].suggestion, './art/peak.svg')
  assert.equal(byCode['case-mismatch'].suggestion, '../art/grid.svg')
  assert.deepEqual(byCode['missing-file'].chain, ['index.html', 'scripts/main.js', 'models/peak.gltf'])
  const root = report(1, broken, '--mode', 'root')
  assert.equal(root.mode, 'root')
  assert.equal(root.summary.errors, 2)
  assert.ok(!root.issues.some(issue => issue.code === 'outside-root'))
})

test('the human report shows the source location and localized correction', () => {
  const en = run(1, broken)
  const zh = run(1, broken, '--lang', 'zh')
  assert.match(en, /Letter case differs/)
  assert.match(en, /Try\s+\.\.\/art\/grid\.svg/)
  assert.match(zh, /文件名大小写不一致/)
  assert.match(zh, /建议改为\s+\.\.\/art\/grid\.svg/)
  for (const output of [en, zh]) assert.match(output, /styles\/theme\.css:\d+:\d+/)
})

test('omitting a single glTF sidecar from the clean build pinpoints just that file', t => {
  const files = contents(fixed)
  delete files['models/peak.bin']
  const { issues } = report(1, pack(t, files))
  assert.equal(issues.length, 1)
  assert.equal(issues[0].code, 'missing-file')
  assert.equal(issues[0].path, 'models/peak.gltf')
  assert.equal(issues[0].target, 'models/peak.bin')
})

test('strict changes the exit status for a warning without changing the JSON', t => {
  const zip = pack(t, {
    'index.html': strToU8('<script type="module">import "three"</script>')
  })
  const normal = report(0, zip)
  assert.equal(normal.summary.errors, 0)
  assert.equal(normal.summary.warnings, 1)
  assert.equal(normal.issues[0].code, 'bare-import')
  assert.deepEqual(report(1, zip, '--strict'), normal)
})

test('offline flags external dependencies while a regular run only counts origins', t => {
  const zip = pack(t, {
    'index.html': strToU8('<script src="https://sdk.example.invalid/game.js"></script>')
  })
  const online = report(0, zip, '--strict')
  assert.equal(online.summary.external, 1)
  assert.deepEqual(online.origins, { 'https://sdk.example.invalid': 1 })
  assert.deepEqual(online.issues, [])
  const offline = report(1, zip, '--offline')
  assert.equal(offline.summary.errors, 1)
  assert.equal(offline.issues[0].code, 'remote-url')
})

test('an explicit entry selects a nested game with spaces in the path', t => {
  const entry = 'My Game/index.html'
  const zip = pack(t, {
    [entry]: strToU8('<img src="./cover%20art.svg">'),
    'My Game/cover art.svg': strToU8('<svg/>')
  })
  const missing = report(1, zip)
  assert.equal(missing.issues[0].code, 'missing-entry')
  assert.equal(missing.issues[0].actual, entry)
  const selected = report(0, zip, '--entry', entry)
  assert.equal(selected.entry, entry)
  assert.equal(selected.summary.references, 1)
})

test('invalid arguments and bad inputs exit 2, separate from build findings', t => {
  const bad = tempFile(t, 'invalid.zip')
  writeFileSync(bad, 'not a ZIP')
  assert.match(run(2), /Usage:/)
  assert.match(run(2, fixed, '--lang', 'unknown'), /Usage:/)
  assert.match(run(2, fixed, '--mode', 'unknown'), /mode/i)
  assert.match(run(2, fixed, '--entry', '../index.html'), /entry/i)
  assert.match(run(2, bad, '--json'), /ZIP/i)
})

test('help and version work without a build', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(run(0, '--version').trim(), manifest.version)
  assert.match(run(0, '-h'), /Usage: assettrail[\s\S]*--base/)
})

test('a known Pages base resolves the entry module and its relative imports in a ZIP', t => {
  const zip = pack(t, {
    'index.html': strToU8('<script type="module" src="/june/assets/start.js"></script>'),
    'assets/start.js': strToU8('import "./effects.js"'),
    'assets/effects.js': strToU8('export const smoke = 1')
  })
  const clean = report(0, zip, '--base', '/june')
  assert.equal(clean.mode, 'custom')
  assert.equal(clean.base, '/june/')
  assert.equal(clean.summary.scanned, 3)
  assert.deepEqual(clean.issues, [])
  const wrong = report(1, zip, '--base', '/junior/')
  assert.equal(wrong.issues[0].code, 'outside-root')
  assert.equal(wrong.issues[0].request, '/june/assets/start.js')
  assert.equal(wrong.issues[0].expected, '/junior/assets/start.js')
})

test('custom URL diagnostics are localized and only the JSON retains URL suffixes', t => {
  const zip = pack(t, {
    'index.html': strToU8('<img src="/cover.svg?token=secret#hidden"><script src="https://user:password@sdk.example.invalid/private.js"></script>'),
    'cover.svg': strToU8('<svg/>')
  })
  const args = [zip, '--base', 'https://site.example/june/', '--offline']
  const en = run(1, ...args)
  const zh = run(1, ...args, '--lang', 'zh')
  assert.match(en, /Request\s+https:\/\/site\.example\/cover\.svg/)
  assert.match(en, /Expected\s+https:\/\/site\.example\/june\/cover\.svg/)
  assert.match(zh, /请求地址\s+https:\/\/site\.example\/cover\.svg/)
  assert.match(zh, /预期地址\s+https:\/\/site\.example\/june\/cover\.svg/)
  for (const output of [en, zh]) assert.doesNotMatch(output, /secret|token|password|private|hidden/)
  const { issues } = report(1, ...args)
  const issue = issues.find(i => i.code === 'outside-root')
  assert.equal(issue.expected, 'https://site.example/june/cover.svg?token=secret#hidden')
})

test('invalid deployment options exit 2 without leaking credentials', () => {
  assert.match(run(2, fixed, '--base', '/june/', '--mode', 'subpath'), /--base.*--mode/)
  const error = run(2, fixed, '--base', 'https://user:private@site.example/repo/?token=hidden')
  assert.match(error, /base/i)
  assert.doesNotMatch(error, /private|hidden/)
})
