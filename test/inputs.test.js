import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { Zip, ZipDeflate, strToU8, zipSync } from 'fflate'
import { readFolder } from '../src/folder.js'
import { glbJson } from '../src/glb.js'
import { readBrowserFolder, readZip } from '../src/zip.js'

test('directory reads skip dependency folders and symlinks, preserve case, and detect stale inventory', async t => {
  const parent = resolve(tmpdir())
  const root = await mkdtemp(join(parent, 'assettrail-input-'))
  t.after(async () => {
    assert.equal(dirname(root), parent)
    await rm(root, { recursive: true, force: true })
  })
  for (const dir of ['node_modules', '.git', 'Assets']) {
    await mkdir(join(root, dir))
    await writeFile(join(root, dir, '地图.png'), 'hi')
  }
  await writeFile(join(root, 'index.html'), '')
  await symlink(join(root, 'Assets'), join(root, 'shortcut'), 'junction')
  await assert.rejects(readFolder(join(root, 'shortcut')), /symlink/)
  const files = await readFolder(root)
  assert.deepEqual(files.map(f => [f.path, f.size]), [['Assets/地图.png', 2], ['index.html', 0]])
  assert.deepEqual(await files[0].read(), strToU8('hi'))
  assert.equal((await files[1].read()).length, 0)
  await writeFile(join(root, 'index.html'), 'changed')
  await assert.rejects(files[1].read(), /changed/)
})

function browserFile(name, size = 3) {
  return { webkitRelativePath: name, size, arrayBuffer: () => strToU8('abc').buffer }
}

test('browser input removes exactly one selected folder and reads only on demand', async () => {
  const files = await readBrowserFolder(['dist/.git/a', 'dist/js/node_modules/y', 'dist/game/index.html'].map(p => browserFile(p)))
  assert.deepEqual(files.map(f => f.path), ['game/index.html'])
  assert.deepEqual(await files[0].read(), strToU8('abc'))
  const mixed = await readBrowserFolder([browserFile('a/b'), browserFile('c/d')])
  assert.deepEqual(mixed.map(f => f.path), ['a/b', 'c/d'])
  const [large] = await readBrowserFolder([browserFile('dist/model.glb', 256 * 1024 * 1024 + 1)])
  await assert.rejects(large.read(), /256 MiB/)
  await assert.rejects(readBrowserFolder([browserFile('../file')]), /Unsafe/)
  await assert.rejects(readBrowserFolder([browserFile('a'), browserFile('a')]), /Duplicate/)
})

test('ZIP central directory keeps wrapper folder, Unicode paths, and nonzero byte offsets', async () => {
  const raw = zipSync({ dist: { '雪.js': strToU8('if (雪) {}'), 'index.html': [strToU8('ok'), { level: 0 }] } })
  const embedded = Buffer.concat([Buffer.alloc(17), raw, Buffer.alloc(7)]).subarray(17, -7)
  const files = await readZip(embedded)
  assert.deepEqual(files.map(f => f.path), ['dist/index.html', 'dist/雪.js'])
  assert.equal(new TextDecoder().decode(await files[0].read()), 'ok')
  assert.deepEqual(await files[1].read(), strToU8('if (雪) {}'))
})

test('ZIP deflation supports multiple input chunks and detects a dishonest length', async () => {
  const data = Uint8Array.from({ length: 700000 }, (_, i) => Math.sin(i) * 255)
  const raw = Buffer.from(zipSync({ 'model.glb': data }))
  assert.ok(raw.length > 4096)
  const [file] = await readZip(raw)
  assert.deepEqual(await file.read(), data)
  const directory = raw.readUInt32LE(raw.length - 6)
  raw.writeUInt32LE(3, directory + 24)
  raw.writeUInt32LE(3, 22)
  const [liar] = await readZip(raw)
  await assert.rejects(liar.read(), /declared size/)
})

test('ZIP checks content checksums lazily', async () => {
  const bytes = Buffer.from(zipSync({ 'texture.png': strToU8('pixels') }, { level: 0 }))
  bytes[bytes.indexOf('pixels')] ^= 1
  const [file] = await readZip(bytes)
  assert.equal(file.size, 6)
  await assert.rejects(file.read(), /checksum/)
})

test('ZIP reads streaming writers and validates data descriptors', async () => {
  const chunks = []
  const writer = new Zip((error, bytes) => {
    if (error) throw error
    chunks.push(bytes)
  })
  const input = new ZipDeflate('index.html')
  writer.add(input)
  input.push(strToU8('running'), true)
  writer.end()
  const raw = Buffer.concat(chunks)
  const [file] = await readZip(raw)
  assert.deepEqual(await file.read(), strToU8('running'))
  raw[raw.readUInt32LE(raw.length - 6) - 1] ^= 1
  await assert.rejects(readZip(raw), /metadata/)
})

test('ZIP rejects ambiguous names, traversal and duplicates after normalization', async () => {
  const data = strToU8('x')
  for (const name of ['../x', '/a.js', 'C:\\x', 'a/../x', 'a//x', 'a\\..\\x', 'x'.repeat(1025)]) {
    await assert.rejects(readZip(zipSync({ [name]: data })), /Unsafe/)
  }
  await assert.rejects(readZip(zipSync({ 'a/x': data, 'a\\x': data })), /Duplicate/)
})

test('ZIP rejects broken headers, unsupported archives and excessive counts or sizes before reading data', async () => {
  const raw = Buffer.from(zipSync({ 'a.js': strToU8('x') }))
  const end = raw.length - 22
  const directory = raw.readUInt32LE(end + 16)
  await assert.rejects(readZip(raw.subarray(0, 12)), /Invalid/)
  await assert.rejects(readZip(raw.subarray(0, -1)), /Invalid/)
  for (const [offset, value, message] of [
    [0, 0, /local header/],
    [30, 65, /Mismatched/],
    [directory + 8, 1, /Encrypted/],
    [directory + 10, 99, /deflated/],
    [directory + 40, 0xa000, /symlinks/],
    [directory + 42, 50000, /local header/],
    [end + 4, 1, /split/]
  ]) {
    const bytes = Buffer.from(raw)
    bytes.writeUInt16LE(value, offset)
    await assert.rejects(readZip(bytes), message)
  }
  const many = Buffer.from(raw)
  many.writeUInt16LE(20_001, end + 8)
  many.writeUInt16LE(20_001, end + 10)
  await assert.rejects(readZip(many), /20,000/)
  raw.writeUInt32LE(2 ** 31 + 1, directory + 24)
  await assert.rejects(readZip(raw), /2 GiB/)
})

function glb() {
  const bytes = Buffer.alloc(36)
  bytes.write('glTF')
  bytes.writeUInt32LE(2, 4)
  bytes.writeUInt32LE(36, 8)
  bytes.writeUInt32LE(4, 12)
  bytes.write('JSON{}  ', 16)
  bytes.writeUInt32LE(4, 24)
  bytes.write('BIN\0', 28)
  return bytes
}

test('GLB returns only the padded JSON chunk, validating version and chunk boundaries', () => {
  assert.equal(glbJson(glb()), '{}  ')
  assert.throws(() => glbJson(glb().subarray(0, 18)), /glTF/)
  for (const [offset, value, message] of [
    [4, 1, /glTF/], [8, 22, /length/], [16, 0, /JSON/], [12, 17 * 1024 * 1024, /16 MiB/],
    [24, 7, /length/], [24, 8, /length/], [28, 0x4e4f534a, /Duplicate/]
  ]) {
    const data = glb()
    data.writeUInt32LE(value, offset)
    assert.throws(() => glbJson(data), message)
  }
})
