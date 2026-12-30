import { parseAsset } from './parse.js'
import { glbJson } from './glb.js'
import { makeIndex, fileURL, resolveRef, mount, requestDetails, sourceURL } from './paths.js'

const TEXT_LIMIT = 8 * 1024 * 1024
const MODEL_LIMIT = 256 * 1024 * 1024
const PARSE_LIMIT = 64 * 1024 * 1024
const MAX_EDGES = 100000
const MAX_ISSUES = 2000
const MAX_DEPTH = 64
const isPage = path => /\.html?$/i.test(path)
const isModel = path => /\.(gltf|glb)$/i.test(path)
const supported = /\.(?:html?|css|[cm]?js|gltf|glb|webmanifest)$/i
const warningCodes = new Set(['bare-import', 'parse-error', 'scan-limit', 'case-collision', 'external-base', 'unresolved-fetch'])

export async function audit(files, { mode, base: deploymentBase, entry = 'index.html', offline = false } = {}) {
  if (deploymentBase !== undefined && mode !== undefined) throw new Error('Specify either base or mode, not both.')
  if (mode === undefined) mode = deploymentBase === undefined ? 'subpath' : 'custom'
  else if (mode !== 'root' && mode !== 'subpath') throw new Error('Expected mode "root" or "subpath".')
  if (typeof entry !== 'string' || !entry || !isPage(entry) || entry.includes('\\') ||
      entry.split('/').some(s => !s || s === '..' || s === '.')) throw new Error('Expected a relative HTML entry path.')
  const site = mount(mode, deploymentBase)
  const index = makeIndex(files)
  const issues = []
  const scanned = new Set()
  const origins = new Map()
  const reached = new Set()
  const visited = new Set()
  const queue = []
  const parsed = new Map()
  const seenIssues = new Set()
  let parseBytes = 0
  let references = 0
  let external = 0
  let truncated = false

  function add(code, props) {
    if (issues.length >= MAX_ISSUES) {
      truncated = true
      return
    }
    const key = JSON.stringify([code, props.path, props.line, props.column, props.url, props.target])
    if (seenIssues.has(key)) return
    seenIssues.add(key)
    issues.push({ severity: warningCodes.has(code) ? 'warning' : 'error', code, ...props })
  }
  for (const [path, actual] of index.collisions) add('case-collision', { path, actual, chain: [path] })

  function enqueue(path, parentChain, document, worker = false) {
    reached.add(path)
    if (!supported.test(path)) return
    const own = fileURL(path, site)
    if (isPage(path)) {
      document = own
      worker = false
    }
    // Linked documents can share a module but resolve a fetch differently.
    const key = JSON.stringify([path, /\.[cm]?js$/i.test(path) ? document.href : '', worker])
    if (visited.has(key)) return
    if (parentChain.length >= MAX_DEPTH || queue.length >= 20000) {
      truncated = true
      return
    }
    visited.add(key)
    queue.push({ path, chain: [...parentChain, path], document, worker })
  }

  async function parse(file) {
    if (parsed.has(file.path)) return parsed.get(file.path)
    const binary = /\.glb$/i.test(file.path)
    let result
    if (file.size > (binary ? MODEL_LIMIT : TEXT_LIMIT) || (!binary && parseBytes + file.size > PARSE_LIMIT)) {
      result = { refs: [], issues: [{ code: 'scan-limit', message: 'File exceeds scan budget.' }] }
    } else {
      const bytes = await file.read()
      try {
        const text = binary ? glbJson(bytes) : new TextDecoder().decode(bytes)
        parseBytes += binary ? text.length : bytes.length
        result = parseBytes > PARSE_LIMIT
          ? { refs: [], issues: [{ code: 'scan-limit', message: 'Scan budget exhausted.' }] }
          : parseAsset(binary ? file.path + '.gltf' : file.path, text)
        scanned.add(file.path)
      } catch (err) {
        result = { refs: [], issues: [{ message: String(err.message).slice(0, 220) }] }
      }
    }
    parsed.set(file.path, result)
    return result
  }

  if (!index.exact.has(entry)) {
    const entries = [...index.exact.keys()].filter(p => p.toLowerCase().endsWith('/' + entry.toLowerCase())).sort()
    const actual = index.folded.get(entry.toLowerCase()) || (entries.length === 1 ? entries[0] : undefined)
    add('missing-entry', { path: entry, actual, chain: [], ...requestDetails(site, fileURL(entry, site), actual) })
  } else enqueue(entry, [], fileURL(entry, site))

  let cursor = 0
  async function drain() {
    while (cursor < queue.length && !truncated) {
      const { path, chain, document, worker } = queue[cursor++]
      const { refs, issues: errors, base } = await parse(index.exact.get(path))
      for (const e of errors) add(e.code || 'parse-error', { path, chain, line: e.line, column: e.column, detail: e.message })
      let source = fileURL(path, site)
      if (base && isPage(path)) {
        try {
          source = new URL(base, source)
          if (source.origin !== site.origin) add('external-base', { path, chain, url: sourceURL(base, site) })
        } catch {
          add('invalid-url', { path, chain, url: sourceURL(base, site) })
        }
      }
      const doc = isPage(path) ? source : document
      for (const ref of refs) {
        if (references >= MAX_EDGES || truncated) {
          truncated = true
          break
        }
        const resolved = resolveRef(ref, ref.document ? doc : source, site, index)
        if (!resolved) continue
        references++
        const { remote, code, ...data } = resolved
        const location = { path, chain, line: ref.line, column: ref.column, kind: ref.kind, url: sourceURL(ref.url, site) }
        if (remote) {
          external++
          origins.set(remote, (origins.get(remote) || 0) + 1)
          if (offline) add('remote-url', location)
        } else if (code) {
          // fetch() can target a local server route, even with a .json suffix.
          const serverRoute = !offline && ref.kind === 'fetch' && code === 'missing-file'
          add(serverRoute ? 'unresolved-fetch' : code, { ...location, ...data })
        } else {
          const isWorker = ref.kind === 'worker'
          enqueue(data.target, chain, isWorker ? fileURL(data.target, site) : doc, worker || isWorker)
        }
      }
    }
  }
  await drain()
  // Model URLs are often constructed dynamically. Trace their sidecars even
  // when the entry graph has no literal reference to the model itself.
  if (index.exact.has(entry) && !truncated) {
    for (const path of [...index.exact.keys()].sort()) {
      if (isModel(path) && !reached.has(path)) enqueue(path, [], fileURL(path, site))
    }
    await drain()
  }
  if (truncated) issues.push({ code: 'scan-limit', severity: 'error', path: entry, chain: [], detail: 'Incomplete scan.' })
  const errors = issues.filter(i => i.severity === 'error').length
  return {
    schemaVersion: 1, entry, mode, ...(site.base ? { base: site.base } : {}), offline,
    summary: {
      files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0),
      scanned: scanned.size, references, external, errors, warnings: issues.length - errors
    },
    origins: Object.fromEntries([...origins].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
    issues
  }
}
