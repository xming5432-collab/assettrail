import { basename, resolve } from 'node:path'
import { audit, readFolder } from './index.js'
import { describe } from './messages.js'
import { addresses, label, reference } from './log.js'

function diagnostics({ issues, summary, base }, dir, lang) {
  const { errors, warnings } = summary
  const zh = lang === 'zh'
  const counts = zh ? errors + ' 个错误，' + warnings + ' 个警告' : 'Errors: ' + errors + ' · Warnings: ' + warnings
  const lines = ['AssetTrail [' + label(basename(dir)) + '] ' + counts]
  if (base) lines.push((zh ? '  部署路径  ' : '  Base  ') + label(base))
  // Show errors first so a long list of warnings cannot obscure a failed build.
  const first = issues.filter(i => i.severity === 'error').slice(0, 10)
  first.push(...issues.filter(i => i.severity === 'warning').slice(0, 10 - first.length))
  for (const issue of first) {
    const { title, hint } = describe(issue.code, lang)
    const location = label(issue.path) + (issue.line ? ':' + issue.line + ':' + issue.column : '')
    const url = reference(issue)
    lines.push('  [' + issue.code + '] ' + title + ' · ' + location + (url ? ' → ' + url : ''))
    if (issue.chain.length > 1) {
      const chain = issue.chain.length <= 5 ? issue.chain : [issue.chain[0], '…', ...issue.chain.slice(-3)]
      lines.push('    ' + chain.map(label).join(' → '))
    }
    for (const address of addresses(issue, zh)) lines.push('    ' + address)
    if (issue.suggestion) lines.push((zh ? '    建议改为 ' : '    Try ') + label(issue.suggestion))
    else if (issue.actual) lines.push((zh ? '    实际文件 ' : '    Found ') + label(issue.actual))
    lines.push('    ' + hint)
  }
  const more = issues.length - first.length
  if (more) lines.push(zh ? '另有 ' + more + ' 条结果，请用 CLI 查看。' : more + ' more findings. Run the CLI for details.')
  return lines.join('\n')
}

export function assetTrail({ mode, base, entry = 'index.html', offline = false, strict = false, lang = 'en' } = {}) {
  const outputs = new WeakMap()
  let config

  return {
    name: 'assettrail',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) {
      config = resolved
    },
    // One build can write several formats to the same folder. Record only
    // actual writes, then check the final contents once per output directory.
    writeBundle(options) {
      const env = this.environment
      const current = env?.config ?? config
      const build = current.build ?? config.build
      if (current.isWorker || current.consumer === 'server' || env?.name === 'ssr' ||
          env?.name === 'worker' || build.ssr || build.write === false) return
      const key = env ?? config
      if (!outputs.has(key)) outputs.set(key, new Set())
      outputs.get(key).add(options.dir ? resolve(options.dir) : resolve(config.root, build.outDir))
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(error) {
        const key = this.environment ?? config
        const dirs = outputs.get(key)
        outputs.delete(key)
        if (error || !dirs) return
        for (const dir of dirs) {
          let report
          try {
            // The intended deployment location is independent of Vite's base.
            report = await audit(await readFolder(dir), { mode, base, entry, offline })
          } catch (err) {
            return this.error('AssetTrail [' + label(basename(dir)) + '] ' + label(err.message))
          }
          if (!report.issues.length) continue
          const message = diagnostics(report, dir, lang)
          if (report.summary.errors || strict) return this.error(message)
          this.warn(message)
        }
      }
    }
  }
}
