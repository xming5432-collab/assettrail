// Optional and networked. Only request public directory listings and .gltf
// JSON. The application, CLI, build and default tests never run this script.
import assert from 'node:assert/strict'
import { audit } from '../src/audit.js'

const revision = '6927e3f720516e33929f0361d564a2c075f4b3d2'
const repo = 'KhronosGroup/glTF-Sample-Assets'
const samples = { BoxTextured: 2, DamagedHelmet: 6, Avocado: 4, Duck: 2 }

async function request(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'assettrail-metadata-check' },
    signal: AbortSignal.timeout(20000), redirect: 'error'
  })
  if (!res.ok) throw new Error(res.status + ' ' + url)
  return res
}

function entry(path, bytes) {
  return {
    path, size: bytes?.length ?? 0,
    async read() {
      if (!bytes) assert.fail('Unexpected content read for ' + path)
      return bytes
    }
  }
}

for (const [name, expected] of Object.entries(samples)) {
  const dir = 'Models/' + name + '/glTF'
  const filename = name + '.gltf'
  const listing = 'https://api.github.com/repos/' + repo + '/contents/' + dir + '?ref=' + revision
  const source = 'https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + dir + '/' + filename
  const names = (await (await request(listing)).json()).filter(f => f.type === 'file').map(f => f.name)
  const bytes = new Uint8Array(await (await request(source)).arrayBuffer())
  const model = JSON.parse(new TextDecoder().decode(bytes))
  const refs = [...(model.images || []), ...(model.buffers || [])]
    .map(i => i.uri).filter(url => url && !url.startsWith('data:'))
  const files = [
    entry('index.html', Buffer.from('<!doctype html><title>AssetTrail</title>')),
    ...names.map(f => entry(dir + '/' + f, f === filename ? bytes : undefined))
  ]
  const clean = await audit(files, { offline: true })
  assert.equal(refs.length, expected)
  assert.equal(clean.summary.references, expected)
  assert.deepEqual(clean.issues, [])
  for (const uri of refs) {
    const omitted = dir + '/' + decodeURIComponent(uri)
    const result = await audit(files.filter(f => f.path !== omitted), { offline: true })
    assert.equal(result.issues.length, 1)
    assert.equal(result.issues[0].code, 'missing-file')
    assert.equal(result.issues[0].target, omitted)
  }
  console.log(name + ' passed with all files and ' + expected + ' single-file omissions.')
}
