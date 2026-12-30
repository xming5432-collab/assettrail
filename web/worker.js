import { audit, MAX_ZIP_BYTES, readBrowserFolder, readZip } from '../src/browser.js'

self.onmessage = async ({ data: { input, options } }) => {
  try {
    let files
    if (input.kind === 'folder') files = await readBrowserFolder(input.files)
    else {
      if (input.file.size > MAX_ZIP_BYTES) throw new Error('ZIP exceeds 512 MiB')
      files = await readZip(new Uint8Array(await input.file.arrayBuffer()))
    }
    const report = await audit(files, options)
    const pages = files.map(f => f.path).filter(p => /\.html?$/i.test(p))
    self.postMessage({ report, pages })
  } catch (error) {
    self.postMessage({ error: error.message || 'Cannot read build.' })
  }
}
