// A synthetic origin makes browser URL resolution independent of the host OS.
// The extra path component represents an unknown mount such as /games/demo/.
export const ORIGIN = 'https://assettrail.invalid'
export const mount = mode => mode === 'root' ? '/' : '/__build__/'
const encodePath = path => path.split('/').map(encodeURIComponent).join('/')
export const fileURL = (path, prefix) => new URL(prefix + encodePath(path), ORIGIN)

function decodePath(path) {
  return path.split('/').map(segment => {
    const decoded = decodeURIComponent(segment)
    if (/[/\\\0]/.test(decoded)) throw new Error('Ambiguous URL segment')
    return decoded
  }).join('/')
}

function localPath(url, prefix) {
  if (url.origin !== ORIGIN || !url.pathname.startsWith(prefix)) return null
  return decodePath(url.pathname.slice(prefix.length))
}

function relativeTo(base, target, prefix) {
  const parent = localPath(new URL('.', base), prefix)
  if (parent === null || !target) return undefined
  const dirs = parent.split('/').filter(Boolean)
  const parts = target.split('/')
  while (dirs.length && parts.length > 1 && dirs[0] === parts[0]) {
    dirs.shift()
    parts.shift()
  }
  return (dirs.length ? '../'.repeat(dirs.length) : './') + parts.map(encodeURIComponent).join('/')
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

export function resolveRef(ref, base, prefix, index) {
  const raw = ref.url.trim()
  if (!raw || /^(?:#|data:|blob:|mailto:|tel:|javascript:|about:)/i.test(raw)) return null
  if (ref.module && !/^(?:\.{1,2}\/|\/|[a-z][\w+.-]*:)/i.test(raw)) {
    return { code: 'bare-import' }
  }
  try {
    if (raw.includes('\\') || /^file:/i.test(raw)) return { code: 'invalid-url' }
    const url = new URL(raw, base)
    if (!/^https?:$/.test(url.protocol)) return { code: 'invalid-url' }
    if (url.origin !== ORIGIN || /^([a-z][\w+.-]*:)?\/\//i.test(raw)) {
      return { remote: url.origin }
    }
    const path = localPath(url, prefix)
    const match = target => index.exact.has(target) ? target : index.folded.get(target.toLowerCase())
    const withSuffix = target => {
      const relative = relativeTo(base, target, prefix)
      return relative && relative + url.search + url.hash
    }
    if (path === null) {
      // Root-relative URLs can still identify a useful fix in the local build.
      const atRoot = decodePath(url.pathname.slice(1))
      const actual = match(atRoot)
      return { code: 'outside-root', target: atRoot, suggestion: actual ? withSuffix(actual) : undefined }
    }
    const target = path.endsWith('/') || !path ? path + 'index.html' : path
    if (index.exact.has(target)) return { target }
    const actual = match(target)
    if (actual) return { code: 'case-mismatch', target, suggestion: withSuffix(actual), actual }
    return { code: 'missing-file', target }
  } catch {
    return { code: 'invalid-url' }
  }
}
