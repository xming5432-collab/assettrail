import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'
import { readBuild, audit } from '../src/index.js'

const executablePath = process.env.CHROMIUM_PATH
const browser = await chromium.launch(executablePath ? { executablePath } : {})
const errors = []
const network = []
try {
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 920 }, offline: true })
  page.setDefaultTimeout(6000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', req => { if (/^https?:/.test(req.url())) network.push(req.url()) })
  await page.goto(pathToFileURL(resolve('dist/AssetTrail.html')).href)
  async function screenshot(name) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SCREENSHOTS) await page.screenshot({ path: 'dist/' + name + '.png', fullPage: true })
  }
  await screenshot('home')
  await page.click('#language')
  await page.mouse.move(0, 0)
  await screenshot('home-en')
  await page.click('#language')
  await page.click('#help')
  await page.click('#dismiss')
  await page.click('#license')
  assert.match(await page.innerText('#dialogBody'), /fflate/)
  await page.keyboard.press('Escape')
  await page.click('#demo')
  await page.waitForSelector('#report:not([hidden]),#problem:not([hidden])')
  assert.equal(await page.isVisible('#problem'), false, await page.innerText('#problem'))
  assert.equal(await page.locator('.issue').count(), 3)
  await screenshot('results')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
  const report = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.deepEqual(report, JSON.parse(JSON.stringify(await audit(await readBuild('examples/broken')))))
  await page.click('#root')
  await page.waitForSelector('.issue')
  assert.equal(await page.locator('.issue').count(), 2)
  await page.click('#language')
  assert.match(await page.innerText('#report'), /Missing file/)
  await page.click('#reset')
  await page.setViewportSize({ width: 390, height: 844 })
  await screenshot('mobile-en')
  await page.click('#language')
  await screenshot('mobile')
  await page.click('#subpath')
  await page.setInputFiles('#zipInput', resolve('dist/fixed.zip'))
  await page.waitForSelector('.pass')
  await page.click('#reset')
  await page.setInputFiles('#folderInput', resolve('examples/broken'))
  await page.waitForSelector('.issue')
  assert.equal(await page.locator('.issue').count(), 3)
  await screenshot('mobile-results')
  await page.click('#reset')
  await page.setInputFiles('#zipInput', { name: 'oops.zip', mimeType: 'application/zip', buffer: Buffer.from('oops') })
  await page.waitForSelector('#problem:not([hidden])')
  await page.click('#demo')
  await page.waitForSelector('.issue')
  assert.equal(await page.isVisible('#problem'), false)
  await page.click('#reset')
  const bytes = zipSync({
    'build/index.html': strToU8('<script src="https://cdn.example.org/three.js"></script>'),
    'build/other.html': strToU8('<h1>Test</h1>')
  })
  await page.setInputFiles('#zipInput', { name: 'nested.zip', mimeType: 'application/zip', buffer: Buffer.from(bytes) })
  await page.waitForSelector('.issue button')
  await page.click('.issue button')
  await page.waitForSelector('.pass')
  await page.check('#offline')
  await page.waitForSelector('.issue')
  assert.match(await page.innerText('.issue'), /cdn.example.org/)
  await page.selectOption('.entry select', 'build/other.html')
  await page.waitForSelector('.pass')
  await page.click('#reset')
  await page.evaluate(data => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(data)], 'drop-test.zip'))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer }))
  }, [...await readFile('dist/fixed.zip')])
  await page.waitForSelector('.pass')
  assert.equal(await page.innerText('#fileName'), 'drop-test.zip')
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('Offline browser check passed: folder, ZIP, demo, export, language, deployment, errors and mobile.')
} catch (err) {
  console.error(errors)
  throw err
} finally {
  await browser.close()
}
