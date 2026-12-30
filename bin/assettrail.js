#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readBuild, audit } from '../src/index.js'
import { describe } from '../src/messages.js'
import { addresses, label, reference } from '../src/log.js'
import { readFile } from 'node:fs/promises'

const usage = [
  'Usage: assettrail <folder|build.zip> [options]',
  '',
  '  --mode subpath|root    Simulate a nested path (default) or the domain root',
  '  --base PATH|URL        Expected deployment, e.g. /repo/ or https://host/repo/',
  '                         Use instead of --mode',
  '  --entry PATH           HTML entry relative to the build (default: index.html)',
  '  --offline              Treat external resource references as errors',
  '  --strict               Treat warnings as failures',
  '  --json                 Print a machine-readable report',
  '  --lang en|zh           Language for the human report (default: en)',
  '  -h, --help             Show these options',
  '  -v, --version          Print the version',
  '',
  'Exit codes: 0 passed, 1 findings, 2 invalid input or usage.'
].join('\n')

function print(report, lang) {
  const zh = lang === 'zh'
  const s = report.summary
  console.log('AssetTrail  /  ' + report.mode + '  /  ' + label(report.entry))
  if (report.base) console.log((zh ? '部署路径  ' : 'Base  ') + label(report.base))
  for (const i of report.issues) {
    const { title, hint } = describe(i.code, lang)
    console.log('\n' + i.severity.toUpperCase() + ' [' + i.code + '] ' + title)
    const url = reference(i)
    console.log('  ' + label(i.path) + (i.line ? ':' + i.line + ':' + i.column : '') + (url ? '  →  ' + url : ''))
    if (i.chain.length > 1) console.log('  ' + i.chain.map(label).join(' → '))
    for (const address of addresses(i, zh)) console.log('  ' + address)
    if (i.detail) console.log('  ' + label(i.detail))
    if (i.actual) console.log((zh ? '  实际文件  ' : '  Found  ') + label(i.actual))
    if (i.suggestion) console.log((zh ? '  建议改为  ' : '  Try    ') + label(i.suggestion))
    console.log('  ' + hint)
  }
  if (s.external) console.log('\n' + (zh ? '外部来源  ' : 'External  ') + Object.keys(report.origins).map(label).join(', '))
  console.log('\n' + (zh
    ? s.files + ' 个文件，' + s.references + ' 条引用，' + s.external + ' 条外部引用，' + s.errors + ' 个错误，' + s.warnings + ' 个警告'
    : s.files + ' files, ' + s.references + ' references, ' + s.external + ' external, ' + s.errors + ' errors, ' + s.warnings + ' warnings'))
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      mode: { type: 'string' }, base: { type: 'string' },
      entry: { type: 'string', default: 'index.html' },
      offline: { type: 'boolean' }, strict: { type: 'boolean' },
      lang: { type: 'string', default: 'en' }, json: { type: 'boolean' },
      help: { short: 'h', type: 'boolean' }, version: { short: 'v', type: 'boolean' }
    }, allowPositionals: true
  })
  if (values.help) return console.log(usage)
  if (values.version) return console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version)
  if (positionals.length !== 1 || !['zh', 'en'].includes(values.lang)) throw new Error(usage)
  if (values.base !== undefined && values.mode !== undefined) throw new Error('Use either --base or --mode.')
  const report = await audit(await readBuild(positionals[0]), values)
  if (values.json) console.log(JSON.stringify(report, null, 2))
  else print(report, values.lang)
  if (report.summary.errors || (values.strict && report.summary.warnings)) process.exitCode = 1
}

main().catch(err => {
  console.error('AssetTrail: ' + (err.message === usage ? usage : label(err.message)))
  process.exitCode = 2
})
