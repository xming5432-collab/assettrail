import { readFile, lstat } from 'node:fs/promises'
import { readFolder } from './folder.js'
import { readZip, MAX_ZIP_BYTES } from './zip.js'
export { readFolder } from './folder.js'
export * from './browser.js'

export async function readBuild(path) {
  const info = await lstat(path)
  if (info.isDirectory()) return readFolder(path)
  if (!info.isFile() || !/\.zip$/i.test(path)) throw new Error('Select a build directory or a .zip file.')
  if (info.size > MAX_ZIP_BYTES) throw new Error('ZIP exceeds the 512 MiB input limit.')
  return readZip(await readFile(path))
}
