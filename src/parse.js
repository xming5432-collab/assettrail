import { parseExpressionAt } from 'acorn'
import { parseHTML } from './parse-html.js'
import { parseCSS } from './parse-css.js'
import { parseJS } from './parse-js.js'

// All parsers use UTF-16 offsets into the original file. Do the line/column
// conversion once here, including for embedded languages in HTML.
function positions(text) {
  const starts = [0]
  for (const match of text.matchAll(/\r\n?|\n/g)) starts.push(match.index + match[0].length)
  return offset => {
    let low = 0, high = starts.length
    while (low + 1 < high) {
      const mid = (low + high) >>> 1
      if (starts[mid] <= offset) low = mid
      else high = mid
    }
    return { line: low + 1, column: offset - starts[low] + 1 }
  }
}

// Validate with the strict JSON grammar first. Acorn then supplies exact
// positions for escaped strings, even when several entries share one URI.
function parseMetadata(text, manifest, out) {
  const source = text.replace(/^\uFEFF/, ' ')
  try {
    JSON.parse(source)
  } catch (error) {
    const offset = Number(error.message.match(/position (\d+)/)?.[1] ?? 0)
    out.issue('Invalid JSON', offset)
    return
  }
  const root = parseExpressionAt(source, 0, { ecmaVersion: 'latest' })
  if (root.type !== 'ObjectExpression') return out.issue('Expected a JSON object', root.start)
  const get = (obj, key) => obj?.properties?.findLast(p => p.key.value === key)?.value
  function collect(obj, list, key, kind) {
    for (const item of get(obj, list)?.elements || []) {
      const value = get(item, key)
      if (typeof value?.value === 'string') out.add(value.value, kind, value.start + 1)
    }
  }
  if (manifest) {
    collect(root, 'icons', 'src', 'icon')
    collect(root, 'screenshots', 'src', 'media')
    for (const shortcut of get(root, 'shortcuts')?.elements || []) {
      collect(shortcut, 'icons', 'src', 'icon')
    }
  } else {
    collect(root, 'buffers', 'uri', 'buffer')
    collect(root, 'images', 'uri', 'texture')
  }
}

/** Extract statically knowable dependencies without executing application code. */
export function parseAsset(path, text) {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  const result = { refs: [], issues: [] }
  const locate = positions(text)
  const out = {
    add(url, kind, offset, flags) {
      if (typeof url === 'string' && url.trim()) {
        result.refs.push({ url, kind, ...locate(offset), ...flags })
      }
    },
    issue(message, offset = 0) {
      result.issues.push({ message, ...locate(offset) })
    },
  }
  try {
    switch (extension) {
      case 'html': case 'htm':
        parseHTML(text, out, result)
        break
      case 'mjs': case 'js': case 'cjs':
        parseJS(text, out, extension === 'cjs')
        break
      case 'css':
        parseCSS(text, out)
        break
      case 'gltf': case 'glb': case 'webmanifest':
        parseMetadata(text, extension === 'webmanifest', out)
        break
    }
  } catch (error) {
    // e.g. deeply nested input beyond the parser's recursion limit.
    out.issue('Could not parse file: ' + error.message, error.pos)
  }
  result.refs.sort((a, b) => a.line - b.line || a.column - b.column)
  return result
}
