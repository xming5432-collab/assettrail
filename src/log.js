// Human-readable output only. Keep generated asset names bounded and keep
// URL credentials, query strings and fragments out of terminal and CI logs.
export function label(value) {
  const text = String(value).split(/[?#]/, 1)[0]
    .replace(/([/\\]{2})[^/\\]*@/g, '$1')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ')
    .replace(/::(?=[\w-]+(?:\s|::))/g, ': :')
  return text.length > 180 ? text.slice(0, 179) + '…' : text
}

export function reference(issue) {
  if (!issue.url || issue.code === 'invalid-url') return ''
  if (['remote-url', 'external-base'].includes(issue.code)) {
    try {
      const raw = issue.url.trim()
      const url = new URL(raw.startsWith('//') ? 'https:' + raw : raw)
      return /^https?:$/.test(url.protocol) ? label(url.origin) : ''
    } catch {
      return ''
    }
  }
  return label(issue.url)
}

export function addresses(issue, zh) {
  const lines = []
  if (issue.request) lines.push((zh ? '请求地址  ' : 'Request   ') + label(issue.request))
  if (issue.expected) lines.push((zh ? '预期地址  ' : 'Expected  ') + label(issue.expected))
  return lines
}
