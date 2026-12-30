import assert from 'node:assert/strict'
import test from 'node:test'
import { audit } from '../src/audit.js'

function files(sources, reads = []) {
  return Object.entries(sources).map(([path, source]) => {
    const data = typeof source === 'string' ? new TextEncoder().encode(source) : source
    return {
      path, size: data.length,
      async read() {
        reads.push(path)
        return data
      }
    }
  })
}

test('CSS cycles terminate and preserve the shortest dependency chain to a missing font', async () => {
  const read = []
  const report = await audit(files({
    'index.html': '<link rel="stylesheet" href="css/main.css?build=4">',
    'css/main.css': '@import "./theme/palette.css"; @import "./theme/palette.css?dark";',
    'css/theme/palette.css': '@import "../main.css";\n@font-face { src: url(../../fonts/ui.woff2#body) }',
    'unused.css': 'main { background: url(broken.png) }',
  }, read))
  assert.deepEqual(read, ['index.html', 'css/main.css', 'css/theme/palette.css'])
  assert.equal(report.issues.length, 1)
  const [issue] = report.issues
  assert.equal(issue.code, 'missing-file')
  assert.equal(issue.target, 'fonts/ui.woff2')
  assert.equal(issue.line, 2)
  assert.deepEqual(issue.chain, read)
})

test('paths are decoded once, with query and fragment preserved on a case fix', async () => {
  const report = await audit(files({
    'site/index.html': '<img src="../img/%E9%9B%AA%20fox%23a.png?rev=12#frame">' +
      '<img src="../img/100%25.png"><img src="../img/literal%2520space.png">',
    'img/雪 Fox#a.png': '',
    'img/100%.png': '',
    'img/literal%20space.png': '',
  }), { entry: 'site/index.html' })
  assert.equal(report.issues.length, 1)
  const [issue] = report.issues
  assert.equal(issue.code, 'case-mismatch')
  assert.equal(issue.target, 'img/雪 fox#a.png')
  assert.equal(issue.actual, 'img/雪 Fox#a.png')
  assert.equal(issue.suggestion, '../img/%E9%9B%AA%20Fox%23a.png?rev=12#frame')
})

test('URLs containing encoded separators, null bytes or malformed escapes cannot masquerade as local files', async () => {
  const urls = ['img%2Fhero.png', 'img%5chero.png', 'img/%00hero.png', 'img/hero%.png', 'file:///img/hero.png']
  const report = await audit(files({
    'index.html': urls.map(url => '<img src="' + url + '">').join(''),
    'img/hero.png': '',
  }))
  assert.deepEqual(report.issues.map(i => i.code), urls.map(() => 'invalid-url'))
})

test('root mode permits absolute paths while subpath mode suggests a portable CSS fix', async () => {
  const inputs = files({
    'index.html': '<link rel="stylesheet" href="css/main.css">',
    'css/main.css': 'body { background: url("/img/head%20shot.png?v=5#alt") }',
    'img/head shot.png': '',
  })
  const report = await audit(inputs)
  assert.equal(report.issues.length, 1)
  assert.equal(report.issues[0].code, 'outside-root')
  assert.equal(report.issues[0].suggestion, '../img/head%20shot.png?v=5#alt')
  assert.deepEqual((await audit(inputs, { mode: 'root' })).issues, [])
})

test('a wrapper directory is suggested as a custom entry without silently changing the entry point', async () => {
  const inputs = files({
    'dist/index.html': '<iframe src="./play/"></iframe>',
    'dist/play/index.html': '<img src="../icon.png">',
    'dist/icon.png': '',
  })
  const ambiguous = await audit(inputs)
  assert.equal(ambiguous.issues[0].code, 'missing-entry')
  assert.equal(ambiguous.issues[0].actual, undefined)
  const single = await audit([inputs[0]])
  assert.equal(single.issues[0].actual, 'dist/index.html')
  const report = await audit(inputs, { entry: 'dist/index.html' })
  assert.deepEqual(report.issues, [])
  assert.equal(report.summary.scanned, 2)
})

test('document base, module URL and worker global resolve their own relative references', async () => {
  const report = await audit(files({
    'index.html': '<base href="game/"><script type="module" src="../js/main.js"></script>',
    'js/main.js': [
      'fetch("world.json")',
      'new URL("./atlas.png", import.meta.url)',
      'new Worker(new URL("./jobs/boot.js", import.meta.url), { type: "module" })',
      'new Worker("local-worker.js")',
    ].join('\n'),
    'game/world.json': '{}',
    'js/atlas.png': '',
    'game/local-worker.js': 'fetch("world.json")',
    'js/jobs/boot.js': 'import "./lib/run.js"',
    'js/jobs/lib/run.js': 'fetch("world.json"); new URL("./sprite.png", import.meta.url)',
    'js/jobs/world.json': '{}',
    'js/jobs/lib/sprite.png': '',
  }), { offline: true })
  assert.deepEqual(report.issues, [])
  assert.equal(report.summary.references, 9)
})

test('classic importScripts reuses the worker global for nested imports and fetches', async () => {
  const reads = []
  const report = await audit(files({
    'index.html': '<script>new Worker("wk/entry.js")</script>',
    'wk/entry.js': 'importScripts("lib/nested.js")',
    'wk/lib/nested.js': 'fetch("data.json"); importScripts("helper.js")',
    'wk/data.json': '{}',
    'wk/helper.js': '',
  }, reads), { offline: true })
  assert.deepEqual(report.issues, [])
  assert.equal(report.summary.references, 4)
  assert.ok(reads.includes('wk/helper.js'))
})

test('one shared script is parsed once but its fetch is resolved per document', async () => {
  const reads = []
  const report = await audit(files({
    'index.html': '<script src="boot.js"></script><iframe src="editor/index.html"></iframe>',
    'editor/index.html': '<script src="../boot.js"></script>',
    'boot.js': 'fetch("prefs.json")',
    'prefs.json': '{}',
  }, reads))
  assert.equal(reads.filter(path => path === 'boot.js').length, 1)
  assert.equal(report.issues.length, 1)
  const [issue] = report.issues
  assert.equal(issue.target, 'editor/prefs.json')
  assert.equal(issue.code, 'unresolved-fetch')
  assert.equal(issue.severity, 'warning')
  assert.deepEqual(issue.chain, ['index.html', 'editor/index.html', 'boot.js'])
})

test('offline mode rejects remote assets and unresolved endpoints, excluding fragments and embedded data', async () => {
  const inputs = files({
    'index.html': '<script src="//cdn.example.org/engine.js"></script><img src="https://cdn.example.org/image.png">' +
      '<img src="data:image/svg+xml,%3Csvg%3E"><svg><use href="#badge"/></svg>' +
      '<script>fetch("status.json")</script>',
  })
  const web = await audit(inputs)
  assert.deepEqual(web.origins, { 'https://cdn.example.org': 2 })
  assert.equal(web.summary.errors, 0)
  assert.equal(web.summary.warnings, 1)
  const offline = await audit(inputs, { offline: true })
  assert.deepEqual(offline.issues.map(i => i.code), ['remote-url', 'remote-url', 'missing-file'])
  assert.equal(offline.summary.errors, 3)
})

test('an external base changes relative references into remote requests', async () => {
  const report = await audit(files({
    'index.html': '<base href="https://cdn.example.org/app/"><img src="./bg.webp">',
  }))
  assert.deepEqual(report.origins, { 'https://cdn.example.org': 1 })
  assert.deepEqual(report.issues.map(i => i.code), ['external-base'])
})

test('case-colliding files do not cause an ambiguous automatic suggestion', async () => {
  const report = await audit(files({
    'index.html': '<img src="logo.svg"><img src="Logo.svg">',
    'Logo.svg': '',
    'LOGO.svg': '',
  }))
  assert.deepEqual(report.issues.map(i => i.code), ['case-collision', 'missing-file'])
  assert.equal(report.issues[1].target, 'logo.svg')
  assert.equal(report.issues[1].suggestion, undefined)
})

function glb(metadata) {
  const json = Buffer.from(JSON.stringify(metadata))
  const length = Math.ceil(json.length / 4) * 4
  const data = Buffer.alloc(20 + length, 32)
  data.write('glTF')
  data.writeUInt32LE(2, 4)
  data.writeUInt32LE(data.length, 8)
  data.writeUInt32LE(length, 12)
  data.write('JSON', 16)
  json.copy(data, 20)
  return data
}

test('both a referenced glTF and a dynamically discovered GLB trace external sidecars', async () => {
  const reads = []
  const report = await audit(files({
    'index.html': '<script src="js/app.js"></script>',
    'js/app.js': 'new GLTFLoader().load("models/ship.gltf")',
    'models/ship.gltf': JSON.stringify({
      buffers: [{ uri: 'ship.bin' }],
      images: [{ uri: 'data:image/png;base64,eA==' }, { uri: './textures/hull.png' }],
    }),
    'models/ship.bin': '',
    'extras/bonus.glb': glb({ images: [{ bufferView: 0 }, { uri: 'snow.png' }] }),
  }, reads))
  assert.ok(!reads.includes('models/ship.bin'))
  assert.deepEqual(report.issues.map(i => [i.target, i.chain]), [
    ['models/textures/hull.png', ['index.html', 'js/app.js', 'models/ship.gltf']],
    ['extras/snow.png', ['extras/bonus.glb']],
  ])
})

test('oversized scripts remain unread and very deep graphs fail visibly', async () => {
  const inputs = files({ 'index.html': '<script src="huge.js"></script>' })
  inputs.push({ path: 'huge.js', size: 9 * 1024 * 1024, read: () => assert.fail('Should not read oversized files') })
  const oversized = await audit(inputs)
  assert.equal(oversized.issues[0].code, 'scan-limit')
  assert.equal(oversized.issues[0].path, 'huge.js')
  const chain = { 'index.html': '<script src="0.js"></script>' }
  for (let i = 0; i < 80; i++) chain[i + '.js'] = 'import "./' + (i + 1) + '.js"'
  const deep = await audit(files(chain))
  assert.equal(deep.summary.errors, 1)
  assert.equal(deep.issues[0].code, 'scan-limit')
  assert.ok(deep.summary.scanned < 80)
})

test('invalid entry paths and duplicate input files are rejected before scanning', async () => {
  for (const entry of ['../index.html', '/index.html', 'a\\index.html', 'game.js']) {
    await assert.rejects(audit([], { entry }), /entry path/)
  }
  const [file] = files({ 'index.html': '' })
  await assert.rejects(audit([file, file]), /Duplicate/)
})
