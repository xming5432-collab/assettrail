import { parse } from 'parse5'
import { decodeHTMLAttribute } from 'entities'
import { parseCSS } from './parse-css.js'
import { parseJS } from './parse-js.js'

// Child parsers report offsets into the inline snippet, including diagnostics.
function embedded(out, position) {
  return {
    add: (url, kind, offset, flags) => out.add(url, kind, position(offset), flags),
    issue: (message, offset = 0) => out.issue(message, position(offset)),
  }
}

function attributePosition(text, location, value) {
  const raw = text.slice(location.startOffset, location.endOffset)
  const prefix = /^[^=]*=\s*["']?/.exec(raw)?.[0].length ?? 0
  const start = location.startOffset + prefix
  const source = raw.slice(prefix)
  if (source.startsWith(value)) return offset => start + offset

  // parse5 normalizes CRLF and character references. Track the difference
  // only for attributes such as style="background:url(&quot;x.png&quot;)".
  const changes = []
  let shift = 0
  for (const match of source.matchAll(/\r\n|&(?:#[xX][a-fA-F0-9]+|#\d+|[a-zA-Z0-9]+);?/g)) {
    const chunk = match[0]
    const size = chunk === '\r\n' ? 1 : decodeHTMLAttribute(chunk).length
    if (size === chunk.length) continue
    const at = match.index - shift
    shift += chunk.length - size
    changes.push({ at, shift })
  }
  return offset => start + offset + (changes.findLast(c => c.at < offset)?.shift || 0)
}

function srcset(value, out) {
  // A candidate URL ends at ASCII whitespace, not the first comma. In
  // particular a data: URL may contain both a comma and a trailing separator.
  const tokens = /[^,\t\n\f\r ][^\t\n\f\r ]*/g
  let match
  while ((match = tokens.exec(value))) {
    let length = match[0].length
    while (match[0][length - 1] === ',') length--
    if (length === match[0].length) {
      const end = value.indexOf(',', tokens.lastIndex)
      const until = end < 0 ? value.length : end
      const descriptor = value.slice(tokens.lastIndex, until).trim()
      tokens.lastIndex = until
      if (descriptor && !/^(?:[1-9]\d*w|(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?x)$/i.test(descriptor)) continue
    }
    out.add(match[0].slice(0, length), 'srcset', match.index)
  }
}

function linkKind(rel) {
  for (const token of rel.toLowerCase().split(/\s+/)) {
    if (token === 'stylesheet' || token === 'manifest') return token
    if (['preload', 'modulepreload', 'prefetch'].includes(token)) return 'preload'
    if (['icon', 'apple-touch-icon', 'mask-icon'].includes(token)) return 'icon'
  }
}

function isJS(type) {
  const mime = type.toLowerCase().split(';')[0].trim()
  return !mime || mime === 'module' || /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/.test(mime)
}

export function parseHTML(text, out, result) {
  const stack = [parse(text, { sourceCodeLocationInfo: true })]
  while (stack.length) {
    const node = stack.pop()
    // Template contents are inert and live outside childNodes.
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) stack.push(node.childNodes[i])
    const tag = node.tagName
    const loc = node.sourceCodeLocation
    if (!tag || !loc?.startTag) continue
    const attrs = Object.fromEntries(node.attrs.map(a => [a.prefix ? a.prefix + ':' + a.name : a.name, a.value]))
    const type = attrs.type || ''

    function attribute(key, kind) {
      const value = attrs[key]
      const position = loc.attrs?.[key]
      if (!value || !position || !kind) return
      const target = embedded(out, attributePosition(text, position, value))
      if (kind === 'srcset') srcset(value, target)
      else if (kind === 'style') parseCSS(value, target)
      else target.add(value, kind, 0)
    }
    function inline(parser) {
      const start = loc.startTag.endOffset
      const source = text.slice(start, loc.endTag?.startOffset ?? loc.endOffset)
      if (source.trim()) parser(source, embedded(out, offset => start + offset))
    }

    attribute('style', 'style')
    if (tag === 'base' && attrs.href !== undefined) result.base ??= attrs.href
    if (tag === 'link') {
      const kind = linkKind(attrs.rel || '')
      attribute('href', kind)
      if (kind === 'preload') attribute('imagesrcset', 'srcset')
    }
    if (tag === 'style' && (!type || type.toLowerCase() === 'text/css')) inline(parseCSS)
    if (tag === 'script' && isJS(type)) {
      if (attrs.src !== undefined) attribute('src', 'script')
      else if (attrs.href !== undefined) attribute('href', 'script')
      else inline(parseJS)
    }
    if (['img', 'source', 'audio', 'video', 'track', 'embed'].includes(tag) ||
        (tag === 'input' && type.toLowerCase() === 'image')) attribute('src', 'media')
    if (tag === 'img' || tag === 'source') attribute('srcset', 'srcset')
    if (tag === 'video') attribute('poster', 'media')
    if (tag === 'iframe' && attrs.srcdoc === undefined) attribute('src', 'iframe')
    if (tag === 'object') attribute('data', 'object')
    if (['image', 'use', 'feImage'].includes(tag)) {
      attribute(attrs.href !== undefined ? 'href' : 'xlink:href', 'media')
    }
  }
}
