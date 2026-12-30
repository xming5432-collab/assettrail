// A path-only simulation must never assume an external origin is local.
const ORIGIN = 'https://assettrail.invalid'
const encodePath = path => path.split('/').map(encodeURIComponent).join('/')
export const fileURL = (path, site) => new URL(site.prefix + encodePath(path), site.origin)

function decodePath(path) {
  return path.split('/').map(segment => {
    const decoded = decodeURIComponent(segment)
    if (/[/\\\0]/.test(decoded)) throw new Error('Ambiguous URL segment')
    return decoded
  }).join('/')
}

export function normalizeBase(input) {
  // Inspect the original segments before URL() silently removes dot segments.
  // Errors never repeat the input, which may include accidental credentials.
  const invalid = new Error('Expected a deployment base like /repo/ or https://example.org/repo/ without credentials, query, fragment or ambiguous segments.')
  if (typeof input !== 'string' || input.trim() !== input || /[\\?#\0-\x1f\x7f]/.test(input)) throw invalid
  const absolute = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(input)
  if (absolute ? absolute[1].includes('@') : !input.startsWith('/')) throw invalid
  const path = absolute ? absolute[2] || '/' : input
  if (path.includes('//')) throw invalid
  try {
    const decoded = decodePath(path)
    if (/[\0-\x1f\x7f]/.test(decoded) || decoded.split('/').some(s => s === '.' || s === '..')) throw invalid
    const url = new URL(input, ORIGIN)
    if (url.username || url.password) throw invalid
    return (absolute ? url.origin : '') + url.pathname + (url.pathname.endsWith('/') ? '' : '/')
  } catch {
    throw invalid
  }
}

export function mount(mode, input) {
  const base = input === undefined ? undefined : normalizeBase(input)
  const absolute = !!base && !base.startsWith('/')
  const { origin, pathname: prefix } = new URL(base || (mode === 'root' ? '/' : '/__build__/'), ORIGIN)
  const decoded = decodePath(prefix)
  return { base, absolute, origin, prefix, decoded, depth: decoded.split('/').length - 2 }
}

export function sourceURL(raw, site) {
  if (!site.base || !raw.includes('@')) return raw
  // Browsers ignore tabs and line breaks even in URL authorities. Strip them
  // before masking user info, including when the host itself fails to parse.
  return raw.replace(/[\t\r\n]/g, '').replace(/^(\s*(?:[a-z][\w+.-]*:[/\\]*|[/\\]{2,}))[^/?#\\]*@/i, '$1')
}

export function requestDetails(site, url, actual) {
  if (!site.base) return {}
  const suffix = url.search + url.hash
  const request = (site.absolute ? url.origin : '') + url.pathname + suffix
  return actual ? { request, expected: site.base + encodePath(actual) + suffix } : { request }
}

function relativeTo(base, target, site) {
  if (base.origin !== site.origin || !target) return undefined
  const parent = decodePath(new URL('.', base).pathname)
  if (!site.base && !parent.startsWith(site.decoded)) return undefined
  const dirs = parent.split('/').filter(Boolean)
  const parts = (site.decoded.slice(1) + target).split('/')
  let shared = 0
  while (shared < dirs.length && shared < parts.length - 1 && dirs[shared] === parts[shared]) shared++
  const up = dirs.length - shared
  return (up ? '../'.repeat(up) : './') + parts.slice(shared).map(encodeURIComponent).join('/')
}

export function makeIndex(files) {
  const exact = new Map()
  const folded = new Map()
  const collisions = []
  for (const file of files) {
    const { path } = file
    if (!path || path.includes('\\') || path.includes('\0') ||
        path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Invalid input path: ' + path)
    }
    if (exact.has(path)) throw new Error('Duplicate input path: ' + path)
    exact.set(path, file)
    const key = path.toLowerCase()
    if (folded.has(key)) {
      if (folded.get(key) !== null) collisions.push([folded.get(key), path])
      folded.set(key, null)
    } else folded.set(key, path)
  }
  return { exact, folded, collisions }
}

export function resolveRef(ref, base, site, index) {
  const raw = ref.url.trim()
  if (!raw || /^(?:#|data:|blob:|mailto:|tel:|javascript:|about:)/i.test(raw)) return null
  if (ref.module && !/^(?:\.{1,2}\/|\/|[a-z][\w+.-]*:)/i.test(raw)) {
    return { code: 'bare-import' }
  }
  let url
  try {
    if (raw.includes('\\') || /^file:/i.test(raw)) return { code: 'invalid-url' }
    url = new URL(raw, base)
    if (!/^https?:$/.test(url.protocol)) return { code: 'invalid-url' }
    if (url.origin !== site.origin || (!site.absolute && /^([a-z][\w+.-]*:)?\/\//i.test(raw))) {
      return { remote: url.origin }
    }
    // Decode components separately so a %2F can never introduce a directory.
    const pathname = decodePath(url.pathname)
    const match = target => index.exact.has(target) ? target : index.folded.get(target.toLowerCase())
    const fix = actual => {
      const relative = relativeTo(base, actual, site)
      return { suggestion: relative && relative + url.search + url.hash, ...requestDetails(site, url, actual) }
    }
    if (!(site.base ? pathname.startsWith(site.decoded) : url.pathname.startsWith(site.prefix))) {
      // Try a missing prefix first, then a different mount at the same depth.
      // Only suggest a file that actually exists and is unambiguous.
      const atRoot = pathname.slice(1)
      let actual = match(atRoot)
      if (site.base && actual === undefined) actual = match(atRoot.split('/').slice(site.depth).join('/'))
      return { code: 'outside-root', target: atRoot, ...fix(actual) }
    }
    const path = pathname.slice(site.decoded.length)
    const target = path.endsWith('/') || !path ? path + 'index.html' : path
    if (index.exact.has(target)) return { target }
    const actual = match(target)
    if (actual) return { code: 'case-mismatch', target, ...fix(actual), actual }
    return { code: 'missing-file', target, ...requestDetails(site, url) }
  } catch {
    return { code: 'invalid-url', ...(url && requestDetails(site, url)) }
  }
}
