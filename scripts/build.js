import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { readFolder } from '../src/folder.js'

const read = path => readFile(path, 'utf8')
const pkg = JSON.parse(await read('package.json'))
const lock = JSON.parse(await read('package-lock.json'))
const licenses = [await read('LICENSE')]
for (const [key, dep] of Object.entries(lock.packages)) {
  if (key && !dep.dev) licenses.push(key.slice(13) + ' ' + dep.version + '\n' + await read(key + '/LICENSE'))
}
async function bundle(path, define = {}) {
  const result = await build({
    entryPoints: [path], bundle: true, write: false, format: 'iife', target: 'es2023',
    minify: true, platform: 'browser', define, legalComments: 'none', logLevel: 'warning'
  })
  return result.outputFiles[0].text
}
await mkdir('dist', { recursive: true })
async function example(name) {
  const content = {}
  for (const file of await readFolder('examples/' + name)) content[file.path] = await file.read()
  const zip = zipSync(content, { mtime: new Date(2026, 0, 1) })
  await writeFile('dist/' + name + '.zip', zip)
  return Buffer.from(zip).toString('base64')
}
const app = await bundle('web/app.js', {
  WORKER_CODE: JSON.stringify(await bundle('web/worker.js')),
  FIXED_ZIP: JSON.stringify(await example('fixed')),
  DEMO_ZIP: JSON.stringify(await example('broken')),
  PAGES_ZIP: JSON.stringify(await example('pages')),
  LICENSES: JSON.stringify(licenses.join('\n\n---\n\n'))
})
const style = await read('web/style.css')
const terrain = await read('web/terrain.svg')
const html = (await read('web/index.html'))
  .replace('/* STYLE */', () => style)
  .replace('<!-- TRAIL -->', () => terrain)
  .replace('<!-- VERSION -->', () => pkg.version)
  .replace('/* APP */', () => app.replace(/<\/script/gi, '<\\/script'))
await writeFile('dist/AssetTrail.html', html)
if (process.argv.includes('--pages')) {
  await writeFile('docs/index.html', html)
  await writeFile('docs/.nojekyll', '')
  console.log('Updated the GitHub Pages preview in docs/.')
}
console.log('Built self-contained dist/AssetTrail.html and three test ZIPs.')
