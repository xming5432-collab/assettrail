import { parse } from 'acorn'
import { base, recursive } from 'acorn-walk'

const loaderNames = new Set([
  'TextureLoader', 'ImageLoader', 'FileLoader', 'AudioLoader', 'GLTFLoader',
  'OBJLoader', 'FBXLoader', 'FontLoader', 'SVGLoader', 'KTX2Loader',
  'ObjectLoader', 'RGBELoader', 'EXRLoader', 'ImageBitmapLoader',
])

// Large bundles may contain thousands of global symbols. Use a parent chain
// rather than copying all those bindings when entering each function.
class Scope extends Map {
  constructor(parent) {
    super()
    this.parent = parent
  }
  has(name) {
    return super.has(name) || Boolean(this.parent?.has(name))
  }
  get(name) {
    return super.has(name) ? super.get(name) : this.parent?.get(name)
  }
}

function literal(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked
}

function member(node) {
  if (node?.type !== 'MemberExpression') return
  return node.computed ? literal(node.property) : node.property.name
}

function globalName(node, scope) {
  if (node?.type === 'Identifier' && !scope.has(node.name)) return node.name
  if (['window', 'self', 'globalThis'].includes(node?.object?.name)) return member(node)
}

// Track simple, direct loader/image bindings only. Calling .load() on an
// arbitrary object is not evidence of a network request.
function resourceType(node, scope) {
  if (node?.type === 'Identifier') return scope.get(node.name)
  if (node?.type === 'NewExpression') {
    const name = node.callee.name ?? member(node.callee)
    if (name === 'Image') return 'media'
    if (loaderNames.has(name) || scope.get(name) === 'loader-constructor') return 'loader'
  }
  if (node?.type === 'CallExpression' && member(node.callee) === 'createElement' &&
      node.callee.object.name === 'document' && literal(node.arguments[0]) === 'img') return 'media'
}

export function parseJS(text, out, commonJS = false) {
  const options = { ecmaVersion: 'latest' }
  let ast
  try {
    ast = parse(text, { ...options, sourceType: 'module' })
  } catch (error) {
    // Classic browser scripts can use syntax forbidden in strict modules.
    try {
      ast = parse(text, { ...options, sourceType: 'script', allowReturnOutsideFunction: commonJS })
    } catch {
      out.issue('Invalid JavaScript: ' + error.message.replace(/ \(\d+:\d+\)$/, ''), error.pos)
      return
    }
  }

  const doc = { document: true }
  const workerURLs = new WeakSet()
  function emit(node, kind, flags) {
    const url = literal(node)
    if (url) out.add(url, kind, node.start + 1, flags)
  }
  function imported(node) {
    emit(node.source, 'import', { module: true })
  }

  recursive(ast, new Scope(), {
    BlockStatement(node, scope, visit) {
      base.BlockStatement(node, new Scope(scope), visit)
    },
    Function(node, scope, visit) {
      const local = new Scope(scope)
      for (const param of node.params) if (param.name) local.set(param.name, null)
      base.Function(node, local, visit)
    },
    ImportDeclaration(node, scope) {
      imported(node)
      for (const spec of node.specifiers) {
        const loader = loaderNames.has(spec.imported?.name)
        scope.set(spec.local.name, loader ? 'loader-constructor' : null)
      }
    },
    ExportAllDeclaration: imported,
    ExportNamedDeclaration(node, scope, visit) {
      imported(node)
      if (node.declaration) visit(node.declaration, scope)
    },
    ImportExpression(node, scope, visit) {
      imported(node)
      base.ImportExpression(node, scope, visit)
    },
    VariableDeclarator(node, scope, visit) {
      base.VariableDeclarator(node, scope, visit)
      if (node.id.name) scope.set(node.id.name, resourceType(node.init, scope))
    },
    AssignmentExpression(node, scope, visit) {
      if (node.operator === '=' && member(node.left) === 'src' &&
          resourceType(node.left.object, scope) === 'media') emit(node.right, 'media', doc)
      if (node.left.name) scope.set(node.left.name, null)
      base.AssignmentExpression(node, scope, visit)
    },
    NewExpression(node, scope, visit) {
      const [url, origin] = node.arguments
      const name = globalName(node.callee, scope)
      if (name === 'URL') {
        const kind = workerURLs.has(node) ? 'worker' : 'url'
        const meta = origin?.object
        if (member(origin) === 'url' && meta?.meta?.name === 'import' && meta.property.name === 'meta') {
          emit(url, kind)
        } else if (member(origin) === 'baseURI' && meta?.name === 'document') {
          emit(url, kind, doc)
        }
      } else if (name === 'Worker' || name === 'SharedWorker') {
        if (url) workerURLs.add(url)
        emit(url, 'worker', doc)
      } else if (name === 'Audio') emit(url, 'media', doc)
      base.NewExpression(node, scope, visit)
    },
    CallExpression(node, scope, visit) {
      const [url] = node.arguments
      const name = globalName(node.callee, scope)
      const method = member(node.callee)
      const object = node.callee.object
      if (name === 'fetch' && /\.[a-z0-9]{1,12}$/i.test(literal(url)?.split(/[?#]/, 1)[0])) {
        emit(url, 'fetch', doc)
      } else if (name === 'importScripts') {
        // Imported classic scripts continue to run in the existing worker.
        for (const arg of node.arguments) emit(arg, 'worker-import', doc)
      } else if (method === 'register' && member(object) === 'serviceWorker' &&
          object.object.name === 'navigator') {
        if (url) workerURLs.add(url)
        emit(url, 'worker', doc)
      } else if (['load', 'loadAsync'].includes(method) && resourceType(object, scope) === 'loader') {
        emit(url, 'loader', doc)
      } else if (method === 'setPath' && object?.name) {
        // Paths configured at runtime would change the meaning of later URLs.
        scope.set(object.name, null)
      }
      base.CallExpression(node, scope, visit)
    },
  })
}
