import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAsset } from '../src/parse.js'

function checkLocations(source, refs) {
  const lines = source.split(/\r\n?|\n/)
  for (const { line, column, url } of refs) {
    const at = lines[line - 1].slice(column - 1)
    assert.ok(at.startsWith(url), 'Expected ' + url + ' at ' + line + ':' + column + ', found ' + at)
  }
}

test('HTML honors the first base and filters navigation, inert content and data scripts', () => {
  const html = [
    '<base href="./game/"><base href="./ignored/">',
    '<link rel="alternate stylesheet" href="theme.css"><link rel="canonical" href="/">',
    '<link REL=modulepreload href="chunk.js"><link rel=manifest href="game.webmanifest">',
    '<a href="page.html">play</a><!-- <script src="a.js"></script> -->',
    '<script type="application/ld+json">{"ref":"image.jpg"}</script>',
    '<template><img src="ghost.png"></template>',
    '<script src="start.js">fetch("ignored.json")</script>',
    '<input type=image src=play.svg><video poster="cover.jpg" src="intro.mp4"><track src=en.vtt></video>',
    '<iframe src="frame.htm"></iframe><object data="scene.svg"></object>',
    '<svg><image xlink:href="star.png"/></svg>',
  ].join('\r\n')
  const { refs, issues, base } = parseAsset('index.HTM', html)
  assert.deepEqual(issues, [])
  assert.equal(base, './game/')
  assert.deepEqual(refs.map(r => r.url), [
    'theme.css', 'chunk.js', 'game.webmanifest', 'start.js', 'play.svg',
    'cover.jpg', 'intro.mp4', 'en.vtt', 'frame.htm', 'scene.svg', 'star.png',
  ])
  checkLocations(html, refs)
})

test('responsive image candidates keep embedded commas and recover past bad descriptors', () => {
  const html = [
    '<picture><source srcset="data:image/png;base64,AA== 1x, photo.png 2x">',
    '<img srcset="small.png, broken.png xyz, large.png 1080w"></picture>',
    '<link rel="preload" as="image" imagesrcset="one.webp 1x, two.webp 2x">',
  ].join('\n')
  const { refs } = parseAsset('index.html', html)
  assert.deepEqual(refs.map(r => r.url), [
    'data:image/png;base64,AA==', 'photo.png', 'small.png', 'large.png', 'one.webp', 'two.webp',
  ])
  checkLocations(html, refs)
})

test('inline snippets refer to original HTML lines, columns and encoded attributes', () => {
  const html = [
    '<style>.item { background: url(icon.png) }</style>',
    '<div style="background: url(&quot;poster.jpg&quot;)"></div>',
    '<script type=module>',
    '  import "./math.mjs";',
    '  const model = new URL("level.gltf", import.meta.url);',
    '</script>',
    '<img src="a.png?a=1&amp;b=2">',
  ].join('\r\n')
  const { refs, issues } = parseAsset('index.html', html)
  assert.deepEqual(issues, [])
  assert.deepEqual(refs.map(r => r.url), ['icon.png', 'poster.jpg', './math.mjs', 'level.gltf', 'a.png?a=1&b=2'])
  checkLocations(html, refs.slice(0, -1))
  assert.equal(refs.at(-1).column, 11)
  assert.equal(refs[2].module, true)
})

test('CSS resolves only real imports, urls, and images within image-set()', () => {
  const css = [
    '@import "main.css" layer(foo);',
    '@import  url( "./theme.css" ) print;',
    '/* url(ghost.png) */',
    'a { background: URL(../img/a.png) center, url("art (1).png"); content: "url(not.png)" }',
    '.b { background-image: image-set("base.png" 1x type("image/png"), url(hi.webp) 2x) }',
    '@font-face { src: local("Sans"), url(./sans.woff2) format("woff2") }',
  ].join('\n')
  const { refs, issues } = parseAsset('play.CSS', css)
  assert.deepEqual(issues, [])
  assert.deepEqual(refs.map(r => r.url), [
    'main.css', './theme.css', '../img/a.png', 'art (1).png', 'base.png', 'hi.webp', './sans.woff2',
  ])
  assert.deepEqual(refs.filter(r => r.kind === 'style-import').map(r => r.line), [1, 2])
  checkLocations(css, refs)
})

test('CSS string and hexadecimal escapes are interpreted as URL text', () => {
  const css = 'body{cursor:url(a\\ b.png),url("c\\20 d.png"),auto}'
  assert.deepEqual(parseAsset('style.css', css).refs.map(r => r.url), ['a b.png', 'c d.png'])
})

test('source maps are ignored and byte-order marks keep their original offsets', () => {
  const css = '\uFEFFa{color:red;background:url(photo.png)} /*# sourceMappingURL=data:application/json,% */'
  const result = parseAsset('dist.css', css)
  assert.deepEqual(result.issues, [])
  assert.equal(result.refs.length, 1)
  checkLocations(css, result.refs)
})

test('module, document and worker references retain distinct resolution contexts', () => {
  const code = [
    'import main from "./main.js"; export { default as foo } from "foo";',
    'export * from "./math.mjs"; await import(`./chunk.js`);',
    'new URL("./level.glb", import.meta.url); new URL("texture.png", document.baseURI);',
    'new Worker("thread.js"); new SharedWorker(new URL("./worker.js", import.meta.url));',
    'navigator.serviceWorker.register("./sw.js");',
    'importScripts("data.js", "./physics.js");',
    'await window.fetch("levels/1.json?cache=no");',
  ].join('\n')
  const { refs, issues } = parseAsset('app.mjs', code)
  assert.deepEqual(issues, [])
  assert.deepEqual(refs.map(r => r.kind), [
    'import', 'import', 'import', 'import', 'url', 'url',
    'worker', 'worker', 'worker', 'worker-import', 'worker-import', 'fetch',
  ])
  assert.ok(refs.slice(0, 4).every(r => r.module && !r.document))
  assert.deepEqual(refs.slice(4).map(r => Boolean(r.document)), [false, true, true, false, true, true, true, true])
  checkLocations(code, refs)
})

test('named loaders, images, and literal audio avoid arbitrary load() guesses', () => {
  const code = [
    'import { GLTFLoader as GLB } from "./gltf.js";',
    'const loader = new GLB(); loader.load("scene.glb");',
    'new THREE.TextureLoader().loadAsync("sprite.png");',
    'const img = document.createElement("img"); img.src = "cloud.webp";',
    'new Audio("start.wav");',
    '{ const loader = unrelated; loader.load("ignore.json"); }',
    'loader.setPath("assets/"); loader.load("undetermined.gltf");',
    'store.load("game.bin"); unrelated.src = "other.png";',
  ].join('\n')
  const { refs, issues } = parseAsset('game.js', code)
  assert.deepEqual(issues, [])
  assert.deepEqual(refs.map(r => r.url), ['./gltf.js', 'scene.glb', 'sprite.png', 'cloud.webp', 'start.wav'])
  assert.ok(refs.slice(1).every(r => r.document))
  checkLocations(code, refs)
})

test('JS ignores computed URLs, API paths, comments, unrelated data and shadowed bindings', () => {
  const code = [
    '// import("ignore.mjs")',
    'const value = "not.png"; fetch("/api/items");',
    'import("./chunk-" + lang); fetch(`items/${id}.png`);',
    'function run(fetch, Worker) { fetch("no.json"); new Worker("no.js") }',
    'new URL("./stuff", runtime);',
    'throw new Error("analysing a file must never execute it");',
  ].join('\n')
  assert.deepEqual(parseAsset('app.js', code), { refs: [], issues: [] })
})

test('glTF extraction keeps real URI positions despite repeated values or escaped keys', () => {
  const json = [
    '{ "extras": { "uri": "not.png" },',
    '  "images": [{"uri":"one.png"},{"bufferView":2},{"uri":"one.png"}],',
    '  "buffers": [{"u\\u0072i":"geo.bin"}]}',
  ].join('\n')
  const { refs, issues } = parseAsset('level.gltf', json)
  assert.deepEqual(issues, [])
  assert.deepEqual(refs.map(r => r.kind), ['texture', 'texture', 'buffer'])
  assert.ok(refs[0].column < refs[1].column)
  checkLocations(json, refs)
})

test('web manifest icons, screenshots and shortcut icons exclude routes', () => {
  const manifest = JSON.stringify({
    start_url: '/', icons: [{ src: './logo.png' }], screenshots: [{ src: 'menu.webp' }],
    shortcuts: [{ url: '/play', icons: [{ src: 'go.png' }] }],
  })
  const { refs } = parseAsset('app.webmanifest', manifest)
  assert.deepEqual(refs.map(r => r.url), ['./logo.png', 'menu.webp', 'go.png'])
  checkLocations(manifest, refs)
})

test('malformed snippets produce diagnostics while sibling references survive', () => {
  const html = '<script>\nconst = 123;\n</script>\n<style>a{</style>\n<img src="good.png">'
  const { refs, issues } = parseAsset('index.html', html)
  assert.deepEqual(issues.map(i => i.line), [2, 4])
  assert.deepEqual(refs.map(r => r.url), ['good.png'])
  assert.equal(parseAsset('missing.gltf', '{"images":[}').issues.length, 1)
  assert.deepEqual(parseAsset('other.json', '{"images":[]}'), { refs: [], issues: [] })
})
