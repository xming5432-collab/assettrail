import { constants } from 'node:fs'
import { lstat, open, opendir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { MAX_ENTRIES, checkPath, fileEntry, sortedEntries } from './zip.js'

async function readSnapshot(path, before) {
  // Recheck identity when a deferred read happens after the directory walk.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const now = await file.stat()
    if (!now.isFile() || now.dev !== before.dev || now.ino !== before.ino ||
        now.size !== before.size || now.mtimeMs !== before.mtimeMs) {
      throw new Error('File changed during scan: ' + path)
    }
    const bytes = new Uint8Array(now.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset)
      if (!bytesRead) throw new Error('File truncated during scan: ' + path)
      offset += bytesRead
    }
    return bytes
  } finally {
    await file.close()
  }
}

export async function readFolder(path) {
  const root = resolve(path)
  if (!(await lstat(root)).isDirectory()) throw new Error('Expected a folder, not a file or symlink')
  const entries = []
  const pending = ['']
  let directories = 0
  while (pending.length) {
    const parent = pending.pop()
    const folder = parent ? join(root, parent.slice(0, -1)) : root
    if (!(await lstat(folder)).isDirectory()) throw new Error('Directory changed during scan: ' + folder)
    for await (const item of await opendir(folder)) {
      if (item.isSymbolicLink() || /^(?:\.git|node_modules)$/i.test(item.name)) continue
      const relative = parent + item.name
      if (item.isDirectory()) {
        // Older Windows Node builds report a junction as a directory in
        // opendir(). Inspect the un-suffixed path before descending.
        if (!(await lstat(join(root, relative))).isDirectory()) continue
        checkPath(relative)
        if (++directories > MAX_ENTRIES) throw new Error('Too many directories (limit 20,000)')
        pending.push(relative + '/')
      } else if (item.isFile()) {
        if (entries.length >= MAX_ENTRIES) throw new Error('Too many files in folder (limit 20,000)')
        const absolute = join(root, relative)
        const stat = await lstat(absolute)
        if (stat.isFile()) entries.push(fileEntry(relative, stat.size, () => readSnapshot(absolute, stat)))
      }
    }
  }
  return sortedEntries(entries)
}
