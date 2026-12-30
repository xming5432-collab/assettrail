import { Inflate } from 'fflate'

const MiB = 1024 * 1024
export const MAX_ZIP_BYTES = 512 * MiB
export const MAX_ENTRIES = 20_000
const MAX_EXPANDED = 2048 * MiB
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function checkPath(path) {
  if (path.length > 1024 || /^[a-z]:/i.test(path) || /[\\\0-\x1f\x7f]/.test(path) ||
      path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe or excessively long input path: ' + JSON.stringify(path.slice(0, 120)))
  }
}

export function fileEntry(path, size, load) {
  checkPath(path)
  return {
    path,
    size,
    async read() {
      if (size > 256 * MiB) throw new Error('File exceeds the 256 MiB read limit: ' + path)
      const result = await load()
      if (result.byteLength !== size) throw new Error('Unexpected file size: ' + path)
      return result
    }
  }
}

export function sortedEntries(files) {
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  for (let i = 1; i < files.length; i++) {
    if (files[i - 1].path === files[i].path) throw new Error('Duplicate path: ' + files[i].path)
  }
  return files
}

export async function readBrowserFolder(files) {
  // webkitdirectory prefixes every item with the name of the selected folder.
  const list = Array.from(files)
  const prefix = list[0]?.webkitRelativePath?.split('/')[0]
  const strip = prefix && list.every(f => f.webkitRelativePath?.startsWith(prefix + '/'))
  if (strip) checkPath(prefix)
  const entries = []
  for (const file of list) {
    const name = file.webkitRelativePath || file.name
    const path = strip ? name.slice(prefix.length + 1) : name
    if (/(^|\/)(\.git|node_modules)\//i.test(path)) continue
    if (entries.length >= MAX_ENTRIES) throw new Error('Too many files in folder (limit 20,000)')
    entries.push(fileEntry(path, file.size, async () => new Uint8Array(await file.arrayBuffer())))
  }
  return sortedEntries(entries)
}

// Validate only files actually read by the scanner. Textures can stay compressed.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

function unpack(data, size, method, crc, path) {
  let result = data
  if (method === 8) {
    // Bound each inflate step even when a ZIP lies about the decompressed size.
    result = new Uint8Array(size)
    let written = 0
    const stream = new Inflate(chunk => {
      if (written + chunk.length > size) throw new Error('ZIP entry expands past its declared size: ' + path)
      result.set(chunk, written)
      written += chunk.length
    })
    for (let i = 0; i < data.length; i += 4096) {
      stream.push(data.subarray(i, i + 4096), i + 4096 >= data.length)
    }
    if (written !== size) throw new Error('Truncated ZIP entry: ' + path)
  }
  let sum = -1
  for (let i = 0; i < result.length; i++) sum = crcTable[(sum ^ result[i]) & 255] ^ (sum >>> 8)
  if ((~sum >>> 0) !== crc) throw new Error('ZIP checksum mismatch: ' + path)
  return result
}

// Parse the central directory first. Eager ZIP helpers can silently overwrite
// duplicate names and inflate unrelated files before a scanner sees any paths.
export async function readZip(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected ZIP bytes')
  if (bytes.length > MAX_ZIP_BYTES) throw new Error('ZIP exceeds the 512 MiB archive limit')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = offset => view.getUint16(offset, true)
  const u32 = offset => view.getUint32(offset, true)

  // End of central directory, followed by at most 65,535 bytes of comment.
  let end = bytes.length - 22
  const min = Math.max(0, end - 65535)
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--
  if (end < min) throw new Error('Invalid or incomplete ZIP archive')
  const count = u16(end + 10)
  const directory = u32(end + 16)
  if (u32(end + 4) || u16(end + 8) !== count || directory + u32(end + 12) !== end) {
    throw new Error('Invalid, split, or ZIP64 archive. Use a single standard ZIP.')
  }
  if (count > MAX_ENTRIES) throw new Error('Too many ZIP entries (limit 20,000)')

  const entries = []
  const ranges = []
  let expanded = 0
  let cursor = directory
  for (let i = 0; i < count; i++) {
    const c = cursor
    if (c + 46 > end || u32(c) !== 0x02014b50) throw new Error('Invalid ZIP directory entry')
    const flags = u16(c + 8)
    const method = u16(c + 10)
    const crc = u32(c + 16)
    const compressed = u32(c + 20)
    const size = u32(c + 24)
    const length = u16(c + 28)
    const local = u32(c + 42)
    cursor += 46 + length + u16(c + 30) + u16(c + 32)
    if (cursor > end || length > 4096 || u16(c + 34)) throw new Error('Invalid ZIP directory entry')
    if (flags & 0x2041) throw new Error('Encrypted ZIP entries are unsupported')
    if (method !== 0 && method !== 8) throw new Error('Use a stored or deflated ZIP archive')
    if ((u16(c + 40) & 0xf000) === 0xa000) throw new Error('ZIP symlinks are unsupported')
    expanded += size
    if (expanded > MAX_EXPANDED) throw new Error('ZIP expanded contents exceed 2 GiB')

    if (local + 30 > directory || u32(local) !== 0x04034b50 ||
        u16(local + 8) !== method || u16(local + 26) !== length) {
      throw new Error('Invalid ZIP local header')
    }
    // Some streaming writers (including fflate) mark a trailing data descriptor
    // only in the local header. In that case sizes and CRC are stored after data.
    const localFlags = u16(local + 6)
    if (localFlags !== flags && localFlags !== (flags | 8)) throw new Error('Mismatched ZIP flags')
    const start = local + 30 + length + u16(local + 28)
    const stop = start + compressed
    if (stop > directory || (method === 0 ? size !== compressed : compressed < 2)) {
      throw new Error('ZIP entry has inconsistent bounds or metadata')
    }
    const descriptor = localFlags & 8
    let metadata = descriptor ? stop : local + 14
    if (descriptor && u32(stop) === 0x08074b50) metadata += 4
    if (metadata + 12 > directory || u32(metadata) !== crc || u32(metadata + 4) !== compressed ||
        u32(metadata + 8) !== size) throw new Error('Inconsistent ZIP entry metadata')
    ranges.push([local, descriptor ? metadata + 12 : stop])
    const name = bytes.subarray(c + 46, c + 46 + length)
    if (!name.every((byte, j) => bytes[local + 30 + j] === byte)) throw new Error('Mismatched ZIP file names')
    const rawPath = utf8.decode(name).replaceAll('\\', '/')
    if (rawPath === './' && !size) continue
    const path = rawPath.replace(/^(?:\.\/)+/, '')
    if (path.endsWith('/')) {
      checkPath(path.slice(0, -1))
      continue
    }
    entries.push(fileEntry(path, size, () => unpack(bytes.subarray(start, stop), size, method, crc, path)))
  }
  if (cursor !== end) throw new Error('Incorrect ZIP directory size')
  ranges.sort((a, b) => a[0] - b[0])
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i][0] < ranges[i - 1][1]) throw new Error('Overlapping ZIP entries')
  }
  return sortedEntries(entries)
}
