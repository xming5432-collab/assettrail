import assert from 'node:assert/strict'
import test from 'node:test'
import { audit } from '../src/audit.js'
import { normalizeBase } from '../src/paths.js'

const pages = 'https://octocat.github.io'

function build(html, assets = {}) {
  return Object.entries({ 'index.html': html, ...assets }).map(([path, text]) => {
    const bytes = new TextEncoder().encode(text)
    return { path, size: bytes.length, read: async () => bytes }
  })
}

test('normalizeBase returns a deployment directory and canonical HTTP(S) origin', () => {
  for (const [input, result] of [
    ['/', '/'],
    ['/repo', '/repo/'],
    ['/repo/', '/repo/'],
    ['/游戏 demo', '/%E6%B8%B8%E6%88%8F%20demo/'],
    ['HTTP://localhost:8080', 'http://localhost:8080/'],
    ['HTTPS://Octocat.GitHub.io:443/repo', pages + '/repo/'],
    ['https://[::1]:8443/repo', 'https://[::1]:8443/repo/'],
  ]) {
    assert.equal(normalizeBase(input), result)
    assert.equal(normalizeBase(result), result)
  }
})

test('ambiguous or unsafe deployment bases are rejected before a file can be read', async () => {
  const unread = [{ path: 'index.html', size: 0, read: () => assert.fail('Read input before validating base') }]
  const invalid = [
    null, 42, '', '   ', 'repo/', './repo', ' /repo/', 'https:repo/', '//example.org/', '///repo',
    'ftp://example.org/app/', 'file:///app/', 'data:text/html,hi', 'https://', 'https:///repo/',
    'https://name:secret@host/repo/', 'https://@host/repo', 'https://example.org:99999',
    '/a/./b', '/a/../b', '/a/%2e/b', '/a/%2e./b', pages + '/%2E%2e/repo/',
    '/repo%2fsub', '/repo%5Csub', '/repo\\sub', '/repo//sub/', '/repo?q', '/repo#',
    '/repo/%00', '/src\n/x', '/repo/%', '/repo/%ff',
  ]
  for (const base of invalid) {
    assert.throws(() => normalizeBase(base), /deployment base/)
    await assert.rejects(audit(unread, { base }), /deployment base/)
  }
  await assert.rejects(audit(unread, { base: '/repo/', mode: 'subpath' }), /base.*mode/)
  await assert.rejects(audit(unread, { mode: 'custom' }), /mode/)
})

test('GitHub Pages project URLs accept correctly mounted absolute, root-relative and module paths', async () => {
  const report = await audit(build(
    '<script type="module" src="/repo/assets/main.js"></script>' +
    '<link rel="stylesheet" href="https://octocat.github.io/repo/assets/main.css">' +
    '<img src="//octocat.github.io:443/repo/logo.png">',
    {
      'assets/main.js': 'import "./chunk.js"; fetch("./data.json")',
      'assets/chunk.js': '',
      'assets/main.css': 'main{background:url("../logo.png")}',
      'logo.png': '',
      'data.json': '{}',
    },
  ), { base: pages + '/repo', offline: true })
  assert.equal(report.schemaVersion, 1)
  assert.equal(report.mode, 'custom')
  assert.equal(report.base, pages + '/repo/')
  assert.equal(report.summary.references, 6)
  assert.equal(report.summary.external, 0)
  assert.deepEqual(report.issues, [])
})

test('a missing or sibling project prefix yields a portable fix relative to the referencing file', async () => {
  const report = await audit(build('<link rel="stylesheet" href="/repo/css/main.css">', {
    'css/main.css': 'a{background:url("/img/Hero%20A.png?v=1#x")}b{background:url("/repo-v2/img/Hero%20A.png")}',
    'img/Hero A.png': '',
  }), { base: pages + '/repo/' })
  assert.deepEqual(report.issues.map(i => [i.code, i.request, i.expected, i.suggestion]), [
    ['outside-root', pages + '/img/Hero%20A.png?v=1#x', pages + '/repo/img/Hero%20A.png?v=1#x', '../img/Hero%20A.png?v=1#x'],
    ['outside-root', pages + '/repo-v2/img/Hero%20A.png', pages + '/repo/img/Hero%20A.png', '../img/Hero%20A.png'],
  ])
})

test('path-only deployments never expose the placeholder origin or guess an external hostname', async () => {
  const report = await audit(build(
    '<img src="/repo/icon.png?x=2#p"><img src="/repo/not-found.png"><img src="/elsewhere/a.png">' +
    '<img src="https://octocat.github.io/repo/Icon.png">',
    { 'Icon.png': '' },
  ), { base: '/repo', offline: true })
  assert.equal(report.base, '/repo/')
  assert.equal(report.summary.external, 1)
  assert.deepEqual(report.issues.map(i => [i.code, i.request, i.expected]), [
    ['case-mismatch', '/repo/icon.png?x=2#p', '/repo/Icon.png?x=2#p'],
    ['missing-file', '/repo/not-found.png', undefined],
    ['outside-root', '/elsewhere/a.png', undefined],
    ['remote-url', undefined, undefined],
  ])
  assert.doesNotMatch(JSON.stringify(report), /assettrail\.invalid/)
})

test('encoded and literal Unicode prefixes resolve identically without double-decoding filenames', async () => {
  const report = await audit(build(
    '<img src="/%e9%9b%aa%20day/icons/100%25.png"><img src="/雪 day/icons/a%2520b.png">' +
    '<img src="/雪%20day/icons%2Fsecret.png"><img src="/雪%20day/icons/lost.png">',
    { 'icons/100%.png': '', 'icons/a%20b.png': '' },
  ), { base: '/雪 day/' })
  assert.equal(report.base, '/%E9%9B%AA%20day/')
  assert.deepEqual(report.issues.map(i => [i.code, i.request]), [
    ['invalid-url', '/%E9%9B%AA%20day/icons%2Fsecret.png'],
    ['missing-file', '/%E9%9B%AA%20day/icons/lost.png'],
  ])
})

test('HTML base and a worker each set their own document-relative URL context', async () => {
  const report = await audit(build(
    '<base href="https://octocat.github.io/repo/play/"><script src="../js/main.js"></script>',
    {
      'js/main.js': 'new Worker(new URL("./jobs/run.js", import.meta.url)); fetch("client.json")',
      'js/jobs/run.js': 'fetch("worker.json")',
    },
  ), { base: pages + '/repo/', offline: true })
  assert.deepEqual(report.issues.map(i => i.request), [
    pages + '/repo/play/client.json', pages + '/repo/js/jobs/worker.json',
  ])
  const outside = await audit(build('<base href="/"><img src="ui.png">', { 'ui.png': '' }), { base: '/repo/' })
  assert.equal(outside.issues[0].expected, '/repo/ui.png')
  assert.equal(outside.issues[0].suggestion, './repo/ui.png')
})

test('only the exact origin is local, and URL credentials stay out of the report', async () => {
  const report = await audit(build(
    '<img src="https://name:secret@octocat.github.io/repo/o.png">' +
    '<img src="//name:secret@octocat.github.io.evil.example/repo/o.png">' +
    '<img src="http://octocat.github.io/repo/o.png">' +
    '<img src="https://octocat.github.io:8443/repo/o.png">',
  ), { base: pages + '/repo/', offline: true })
  assert.equal(report.summary.external, 3)
  assert.equal(report.issues[0].request, pages + '/repo/o.png')
  assert.doesNotMatch(JSON.stringify(report), /secret|name:/)
})

test('a nested entry hints at the correct deployed URL without automatically selecting it', async () => {
  const report = await audit(build('', { 'dist/index.html': '' }).slice(1), { base: '/repo' })
  assert.deepEqual(report.issues.map(i => [i.code, i.request, i.expected]), [
    ['missing-entry', '/repo/index.html', '/repo/dist/index.html'],
  ])
})

test('legacy root and subpath reports do not expose custom deployment properties', async () => {
  for (const mode of ['root', 'subpath']) {
    const report = await audit(build('<img src="/icon.png">', { 'Icon.png': '' }), { mode })
    assert.equal(report.mode, mode)
    assert.equal('base' in report, false)
    assert.equal('request' in report.issues[0], false)
    assert.equal('expected' in report.issues[0], false)
    assert.equal(report.issues[0].suggestion, './Icon.png')
  }
})
