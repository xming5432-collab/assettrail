import { basename, resolve } from 'node:path'
import { audit, readFolder } from './index.js'
import { describe } from './messages.js'

// Never log query strings, fragments, URL credentials or parser excerpts.
// Keep build logs bounded even if the input is a large generated bundle.
function label(value) {
  const path = value.slice(0, 141).split(/[?#]/, 1)[0]
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ')
    .replaceAll('::', ': :')
  return path.length > 140 ? path.slice(0, 139) + '…' : path
}

function reference(issue) {
  if (!issue.url || issue.code === 'invalid-url') return ''
  if (['remote-url', 'external-base'].includes(issue.code)) {
    try {
      const url = new URL(issue.url, 'https://assettrail.invalid')
      return /^https?:$/.test(url.protocol) ? label(url.origin) : ''
    } catch {
      return ''
    }
  }
  return label(issue.url)
}

function diagnostics({ issues, summary }, dir, lang) {
  const { errors, warnings } = summary
  const zh = lang === 'zh'
  const counts = zh ? errors + ' 个错误，' + warnings + ' 个警告' : 'Errors: ' + errors + ' · Warnings: ' + warnings
  const lines = ['AssetTrail [' + label(basename(dir)) + '] ' + counts]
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
    if (issue.suggestion) lines.push((zh ? '    建议改为 ' : '    Try ') + label(issue.suggestion))
    else if (issue.actual) lines.push((zh ? '    实际文件 ' : '    Found ') + label(issue.actual))
    lines.push('    ' + hint)
  }
  const more = issues.length - first.length
  if (more) lines.push(zh ? '另有 ' + more + ' 条结果，请用 CLI 查看。' : more + ' more findings. Run the CLI for details.')
  return lines.join('\n')
}

export function assetTrail({ mode = 'subpath', entry = 'index.html', offline = false, strict = false, lang = 'en' } = {}) {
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
            report = await audit(await readFolder(dir), { mode, entry, offline })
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
