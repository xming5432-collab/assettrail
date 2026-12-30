import postcss from 'postcss'
import parseValue from 'postcss-value-parser'

function unescapeCSS(value) {
  return value.replace(/\\(?:([0-9a-f]{1,6})(?:\r\n|[\t\n\f\r ])?|(\r\n|[\n\r\f])|(.))/gi,
    (_, hex, newline, char) => {
      if (!hex) return newline ? '' : char
      const code = Number.parseInt(hex, 16)
      if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD'
      return String.fromCodePoint(code)
    })
}

function references(value, offset, isImport, out) {
  if (!isImport && !/(?:url|image-set)\(/i.test(value)) return
  const parsed = parseValue(value)
  function stringURL(node) {
    out.add(unescapeCSS(node.value), isImport ? 'style-import' : 'style-url', offset + node.sourceIndex + 1)
  }
  const first = parsed.nodes.find(n => !['space', 'comment'].includes(n.type))
  if (isImport && first?.type === 'string') stringURL(first)

  parsed.walk(node => {
    if (node.type !== 'function') return
    const name = node.value.toLowerCase()
    if (name === 'image-set' || name === '-webkit-image-set') {
      // Accept quoted images, but not strings nested in type("image/webp").
      for (const item of node.nodes) if (item.type === 'string') stringURL(item)
    }
    if (name !== 'url') return
    const parts = node.nodes.filter(n => !['space', 'comment'].includes(n.type))
    if (parts[0]?.type === 'string') stringURL(parts[0])
    else if (parts.length && !parts.some(n => n.type === 'function')) {
      // Uppercase URL() can be tokenized into multiple slash-separated nodes.
      const start = parts[0].sourceIndex
      const raw = value.slice(start, parts.at(-1).sourceEndIndex)
      if (!/^var\(/i.test(raw)) {
        out.add(unescapeCSS(raw), isImport ? 'style-import' : 'style-url', offset + start)
      }
    }
    return false
  })
}

export function parseCSS(text, out) {
  let root
  try {
    // Report the bundled CSS position. Never follow source-map annotations.
    root = postcss.parse(text.replace(/^[\uFEFF\uFFFE]/, ' '), { from: undefined, map: false })
  } catch (error) {
    out.issue('Invalid CSS: ' + (error.reason || error.message), error.input?.offset)
    return
  }
  root.walkDecls(node => {
    const start = node.source.start.offset + node.prop.length + node.raws.between.length
    references(node.raws.value?.raw ?? node.value, start, false, out)
  })
  root.walkAtRules(/^import$/i, node => {
    const start = node.source.start.offset + 1 + node.name.length + node.raws.afterName.length
    references(node.raws.params?.raw ?? node.params, start, true, out)
  })
}
