import { describe } from '../src/messages.js'
import { normalizeBase } from '../src/paths.js'

const $ = s => document.querySelector(s)
function el(tag, text, className) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

const words = {
  help: ['Guide', '使用说明'], title: ['Check your web build', '网页资源检查器'],
  lead: ['Find broken paths, missing files and case mismatches before you publish a website or a web game.',
    '发布网页或游戏前，检查构建包里缺失的文件、大小写错误和部署后会失效的资源路径。'],
  target: ['Deployment', '部署位置'], subpath: ['Subfolder', '子目录'], root: ['Site root', '网站根目录'],
  offline: ['Require offline assets', '要求离线可用'], drop: ['Drop a ZIP file here', '将 ZIP 文件拖到这里'],
  types: ['Or select a build folder containing index.html', '也可以直接选择包含 index.html 的构建目录'],
  pickFolder: ['Select folder', '选择文件夹'], pickZip: ['Choose ZIP', '选择 ZIP'],
  private: ['Files stay on this device. No uploads.', '仅在本机检查，文件不会上传'],
  demo: ['Broken files demo', '缺失文件示例'], license: ['Licenses', '开源许可'],
  pagesDemo: ['GitHub Pages demo', 'GitHub Pages 示例'],
  pagesGuide: ['Fix a Pages 404', '排查 Pages 404'],
  download: ['Offline app', '下载离线版'], feedback: ['Report a problem', '反馈问题'],
  own: ['Check your build', '检查自己的项目'],
  star: ['Star AssetTrail on GitHub', '在 GitHub 上给 AssetTrail 加星'],
  bookmark: ['Found this useful?', '检查有帮助？'],
  share: ['Copy demo link', '复制示例链接'], copied: ['Link copied', '已复制链接'],
  custom: ['Custom URL', '指定地址'], base: ['Publish at', '发布地址'],
  baseHelp: ['Enter a directory URL or path, such as /my-game/. This is a local simulation. No site is contacted.',
    '可填写完整网址或 /my-game/ 这样的目录路径。仅在本机模拟，不访问该网站。'],
  badBase: ['Use a directory path starting with / or an HTTP(S) URL without credentials, queries or fragments.',
    '请输入以 / 开头的目录路径或 HTTP(S) 发布地址，去掉账号密码、查询参数和片段。'],
  apply: ['Apply', '应用'], recheck: ['Recheck', '重新检查'],
  applied: ['Address set. Choose a ZIP or folder below.', '已设置地址，请选择下方的 ZIP 或文件夹。'],
  checkedAt: ['Checked at', '本次检查地址'], request: ['Browser requests', '浏览器请求'],
  expected: ['File location', '文件实际位置'], config: ['Check your Vite base and rebuild', '检查 Vite 的 base 设置并重新构建'],
  pagesIntro: ['This build points to /atlas/. A move to /renamed/ breaks the script and stylesheet. Recheck the original location to see the difference.',
    '这个构建包里的脚本和样式仍指向 /atlas/。仓库改名为 /renamed/ 后，两条引用都会失效。切回原地址可对比检查结果。'],
  original: ['Try /atlas/', '切回 /atlas/'], renamed: ['Try /renamed/', '模拟改名为 /renamed/'],
  filesIntro: ['The model is in the ZIP, but its geometry is missing. Follow peak.gltf to peak.bin below, then compare the repaired ZIP.',
    '压缩包里有模型文件，却缺少几何数据。沿下方的引用链从 peak.gltf 找到 peak.bin，再对比修复后的 ZIP。'],
  filesFixed: ['This ZIP includes models/peak.bin, uses ./art/peak.svg and matches the lowercase filename grid.svg.',
    '这个 ZIP 补齐了 models/peak.bin，把图片路径改为 ./art/peak.svg，并使用与文件名一致的小写 grid.svg。'],
  tryFixed: ['Check fixed ZIP', '检查修复后的 ZIP'], tryBroken: ['Check broken ZIP', '检查原始 ZIP'],
  pagesOK: ['Both assets resolve under /atlas/. Simulate a repository rename to see what changes.',
    '两条资源引用都能在 /atlas/ 下找到。模拟仓库改名可查看路径会发生什么变化。'],
  busy: ['Checking references…', '正在检查资源引用…'], cancel: ['Cancel', '取消'],
  problem: ['Could not read the build. ', '无法读取构建包。'], choose: ['Drop one ZIP file, or use Select folder.', '请拖入一个 ZIP 文件，或点击“选择文件夹”。'],
  result: ['BUILD REPORT', '检查报告'], reset: ['New scan', '重新选择'], save: ['Export JSON', '导出 JSON'],
  all: ['All', '全部'], error: ['Errors', '错误'], warning: ['Warnings', '警告'],
  diagnostics: ['Findings', '问题清单'], files: [' files', ' 个文件'], refs: [' references', ' 条引用'],
  external: [' external', ' 条外部引用'], origins: ['External origins', '外部来源'],
  clean: ['No broken references found', '未发现失效的静态引用'],
  scope: ['Generated URLs, server routes and external availability need a runtime check.', '动态拼接的路径、服务端接口和外部资源可用性仍需运行时验证。'],
  try: ['Try', '建议改为'], actual: ['Found', '实际文件'], show: ['Show more', '显示更多'],
  retry: ['Check with this entry', '用此文件作为入口检查'], entry: ['Entry', '入口'],
  edit: ['Choose another entry', '更换入口文件'],
  inspect: ['How to check a build', '怎么检查构建包'],
  about: ['Select the finished build directory (often dist) or a standard ZIP up to 512 MiB. Put index.html at its root. This tool runs locally without loading your scripts or sending network requests.',
    '选择构建完成的目录（通常为 dist），或不超过 512 MiB 的标准 ZIP。将 index.html 放在顶层。检查时不会执行项目脚本，也不会发送网络请求。'],
  where: ['Choose a deployment location', '如何选择部署位置'],
  modes: ['Subfolder tests portability to an unknown directory. Site root simulates example.com/. Custom URL checks a specific directory such as https://name.github.io/project/. Enter the folder containing the build, without index.html. Require offline assets flags external URLs and missing fetch files as errors.',
    '子目录用于测试能否部署到任意目录。网站根目录模拟 example.com/。指定地址可模拟 https://name.github.io/project/ 这样的发布位置，填写构建目录的地址，不带 index.html。开启“要求离线可用”会把外部引用和本地缺失的 fetch 文件列为错误。'],
  limits: ['What gets checked', '检查范围'],
  support: ['The scanner traces literal references through HTML, CSS, JavaScript, web manifests and local glTF / GLB models. It cannot infer arbitrary JavaScript expressions, import maps or server rewrites. A pass is not a runtime test. The JSON report includes file paths and URLs. Review it before sharing.',
    '工具从 HTML 入口追踪 CSS、JavaScript、Web 清单及 glTF / GLB 模型中的静态引用。无法推断任意脚本表达式、导入映射或服务器重写规则。通过检查后仍需实际运行。JSON 报告包含文件路径和网址，分享前请检查敏感内容。']
}

let lang = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
const params = new URLSearchParams(location.search)
if (['en', 'zh'].includes(params.get('lang'))) lang = params.get('lang')
if (location.hash === '#zh' || location.hash === '#en') lang = location.hash.slice(1)
const t = key => words[key][lang === 'zh' ? 1 : 0]
let mode = 'subpath', entry = 'index.html', input, report, task, pages = [], filter = 'all', visible = 50

function translate() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = 'AssetTrail · ' + t('title')
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t)
  $('#langName').textContent = lang === 'zh' ? 'English' : '中文'
  $('#guideLink').href = 'https://github.com/xming5432-collab/assettrail/blob/main/docs/github-pages' + (lang === 'zh' ? '.zh-CN' : '') + '.md'
  $('.repoLink').ariaLabel = t('star')
  $('#help').ariaLabel = t('help')
  $('#dismiss').ariaLabel = lang === 'zh' ? '关闭' : 'Close'
  updateBaseControls()
  if (report) render()
}

function updateBaseControls() {
  $('#basePanel').hidden = mode !== 'custom'
  for (const node of document.querySelectorAll('.seg button')) node.setAttribute('aria-pressed', String(node.id === mode))
  $('#applyBase').textContent = t(input ? 'recheck' : 'apply')
  $('#baseHelp').textContent = t(!input && $('#base').dataset.applied ? 'applied' : 'baseHelp')
}

function showURL(label, value) {
  const row = el('div', null, 'urlRow ' + label)
  row.append(el('span', t(label)), el('code', value))
  return row
}

function renderIssue(issue) {
  const { title, hint } = describe(issue.code, lang)
  const box = el('article', null, 'issue')
  const heading = el('h3')
  heading.append(el('span', t(issue.severity), 'badge ' + issue.severity), title,
    el('code', issue.path + (issue.line ? ':' + issue.line + ':' + issue.column : '')))
  box.append(heading)
  const trail = [...issue.chain]
  if (issue.url) trail.push(issue.url)
  if (trail.length > 1) {
    const trace = el('div', null, 'trace')
    trail.forEach((path, n) => {
      if (n) trace.append('  →  ')
      trace.append(el('code', path))
    })
    box.append(trace)
  }
  if (issue.detail) box.append(el('div', issue.detail, 'detail'))
  if (issue.actual) box.append(el('div', t('actual') + '  ' + issue.actual, 'detail'))
  if (issue.request) box.append(showURL('request', issue.request))
  if (issue.expected) box.append(showURL('expected', issue.expected))
  if (issue.code === 'outside-root' && report.base) {
    const fix = el('p', t('config') + '  ', 'hint')
    fix.append(el('code', 'base: ' + JSON.stringify(new URL(report.base, 'https://example.org').pathname)))
    box.append(fix)
  } else box.append(el('p', hint, 'hint'))
  if (issue.suggestion) box.append(el('code', t('try') + '  ' + issue.suggestion, 'suggest'))
  if (issue.code === 'missing-entry' && issue.actual) {
    const retry = el('button', t('retry'), 'quiet')
    retry.onclick = () => { entry = issue.actual; scan() }
    box.append(retry)
  }
  return box
}

function render() {
  const { summary: s, issues, origins } = report
  const region = $('#report')
  region.replaceChildren()
  $('#fileName').textContent = input.name
  $('#reset span').textContent = t(input.sample ? 'own' : 'reset')
  const heading = el('div', null, 'heading')
  heading.append(el('h2', issues.length ? t('diagnostics') : t('clean')))
  const filters = el('div', null, 'filters')
  for (const [key, amount] of [['all', issues.length], ['error', s.errors], ['warning', s.warnings]]) {
    const button = el('button', t(key) + ' ' + amount)
    button.setAttribute('aria-pressed', String(key === filter))
    button.disabled = !amount
    button.onclick = () => { filter = key; visible = 50; render() }
    filters.append(button)
  }
  if (issues.length) heading.append(filters)
  const totals = el('div', null, 'totals')
  const size = s.bytes < 1024 ? s.bytes + ' B' : s.bytes < 1048576
    ? (s.bytes / 1024).toFixed(1) + ' KiB' : (s.bytes / 1048576).toFixed(2) + ' MiB'
  for (const text of [s.files + t('files'), s.references + t('refs'), s.external + t('external'), size]) {
    totals.append(el('span', text))
  }
  region.append(heading, totals)
  if (report.base) region.append(showURL('checkedAt', report.base))
  if (input.sample === 'files') {
    const fixed = input.fixed
    const callout = el('div', null, 'pagesTip')
    const compare = el('button', t(fixed ? 'tryBroken' : 'tryFixed'), 'secondary')
    compare.id = 'compareZip'
    compare.onclick = () => {
      if (getDeployment()) scanDemo('files', !fixed)
    }
    callout.append(el('p', t(fixed ? 'filesFixed' : 'filesIntro')), compare)
    region.append(callout)
  }
  if (input.sample === 'pages' && report.base && [atlas, renamed].includes(report.base)) {
    const old = report.base === atlas
    const callout = el('div', null, 'pagesTip')
    const compare = el('button', old ? t('renamed') : t('original'), 'secondary')
    compare.onclick = () => {
      $('#base').value = old ? renamed : atlas
      scan()
    }
    callout.append(el('p', t(old ? 'pagesOK' : 'pagesIntro')), compare)
    region.append(callout)
  }
  if (pages.length > 1 || (pages.length && !pages.includes('index.html'))) {
    const current = el('label', t('entry'), 'entry')
    const select = el('select')
    select.setAttribute('aria-label', t('edit'))
    const choices = pages.includes('index.html') ? pages : ['index.html', ...pages]
    for (const page of choices) {
      const option = el('option', page)
      option.value = page
      select.append(option)
    }
    select.value = entry
    select.onchange = () => { entry = select.value; scan() }
    current.append(select)
    region.append(current)
  }
  const findings = el('div')
  findings.id = 'findings'
  if (!issues.length) findings.append(el('div', t('scope'), 'pass'))
  const selected = issues.filter(i => filter === 'all' || filter === i.severity)
  for (const issue of selected.slice(0, visible)) findings.append(renderIssue(issue))
  if (selected.length > visible) {
    const more = el('button', t('show') + ' (' + (selected.length - visible) + ')', 'secondary')
    more.onclick = () => { visible += 50; render() }
    findings.append(more)
  }
  region.append(findings)
  if (s.external) {
    const details = el('details')
    details.append(el('summary', t('origins') + ' · ' + Object.keys(origins).length))
    for (const [origin, count] of Object.entries(origins)) details.append(el('code', origin + ' × ' + count))
    region.append(details)
  }
  const more = el('div', null, 'actions')
  const link = el('a', t('star'))
  link.href = $('.repoLink').href
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  const message = el('div', t('bookmark') + ' ')
  message.append(link)
  more.append(message)
  if (input.sample) {
    // Share only a fixed demo identifier and language, never the user's
    // directory, custom URL, report, or parameters from the current location.
    const sample = input.sample
    const copy = el('button', t('share'), 'quiet')
    copy.onclick = async () => {
      const url = 'https://xming5432-collab.github.io/assettrail/?demo=' + sample + '&lang=' + lang
      try {
        await navigator.clipboard.writeText(url)
        copy.textContent = t('copied')
        setTimeout(() => { copy.textContent = t('share') }, 2000)
      } catch {
        openDialog(t('share'), [el('code', url)])
      }
    }
    more.append(copy)
  }
  region.append(more)
}

function view(error) {
  $('.resultTop').hidden = !report
  $('.hero').hidden = Boolean(report)
  $('#drop').hidden = Boolean(report || task)
  $('#progress').hidden = !task
  $('#report').hidden = !report
  $('#problem').hidden = !error
  $('#problem').textContent = error || ''
  $('#demo').disabled = Boolean(task)
  $('#pagesDemo').disabled = Boolean(task)
  updateBaseControls()
  if (report) render()
  else $('#report').replaceChildren()
}
function clear(error) {
  task?.terminate()
  task = report = input = null
  pages = []
  entry = 'index.html'
  if (!error) {
    $('#baseError').hidden = true
    $('#base').removeAttribute('aria-invalid')
  }
  $('#zipInput').value = $('#folderInput').value = ''
  view(error)
}

const workerURL = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }))
function getDeployment() {
  if (mode !== 'custom') return { mode }
  try {
    const base = normalizeBase($('#base').value.trim())
    $('#base').value = base
    $('#base').dataset.applied = 'true'
    $('#baseError').hidden = true
    $('#base').removeAttribute('aria-invalid')
    return { base }
  } catch {
    $('#baseError').hidden = false
    $('#base').setAttribute('aria-invalid', 'true')
    $('#base').focus()
    return null
  }
}
function scan(next) {
  if (next) {
    input = next
    entry = 'index.html'
  }
  const deployment = getDeployment()
  if (!deployment) {
    if (next) {
      task?.terminate()
      task = report = null
      view()
    }
    return
  }
  if (!input) return updateBaseControls()
  task?.terminate()
  report = null
  visible = 50
  filter = 'all'
  try {
    const worker = task = new Worker(workerURL)
    view()
    worker.onmessage = event => {
      if (worker !== task) return
      if (event.data.error) return clear(t('problem') + event.data.error)
      report = event.data.report
      pages = event.data.pages
      worker.terminate()
      task = null
      view()
    }
    worker.onerror = e => { if (worker === task) clear(t('problem') + e.message) }
    worker.postMessage({ input, options: { ...deployment, entry, offline: $('#offline').checked } })
  } catch (e) { clear(t('problem') + e.message) }
}
function fileScan(file) {
  if (!file || !/\.zip$/i.test(file.name)) return clear(t('choose'))
  scan({ kind: 'zip', file, name: file.name })
}
const atlas = 'https://demo.github.io/atlas/'
const renamed = 'https://demo.github.io/renamed/'
function scanDemo(sample, fixed = false) {
  const encoded = sample === 'pages' ? PAGES_ZIP : fixed ? FIXED_ZIP : DEMO_ZIP
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const name = sample === 'pages' ? 'pages.zip' : fixed ? 'fixed.zip' : 'broken.zip'
  scan({ kind: 'zip', file: new File([bytes], name), name, sample, fixed })
}
function showDemo(pagesDemo) {
  mode = pagesDemo ? 'custom' : 'subpath'
  if (pagesDemo) $('#base').value = renamed
  scanDemo(pagesDemo ? 'pages' : 'files')
}
$('#demo').onclick = () => showDemo(false)
$('#pagesDemo').onclick = () => showDemo(true)
$('#reset').onclick = $('#cancel').onclick = () => {
  if (input?.sample) {
    mode = 'subpath'
    $('#base').value = ''
    delete $('#base').dataset.applied
    $('#offline').checked = false
    if (/^https?:$/.test(location.protocol)) history.replaceState(null, '', location.pathname + '?lang=' + lang)
  }
  clear()
}
$('#language').onclick = () => {
  lang = lang === 'zh' ? 'en' : 'zh'
  translate()
}
$('#pickFolder').onclick = () => $('#folderInput').click()
$('#pickZip').onclick = () => $('#zipInput').click()
$('#zipInput').onchange = e => { if (e.target.files.length) fileScan(e.target.files[0]) }
$('#folderInput').onchange = e => {
  const files = Array.from(e.target.files)
  if (files.length) scan({ kind: 'folder', name: files[0].webkitRelativePath.split('/')[0], files })
}
window.ondragover = e => {
  e.preventDefault()
  if (!$('#drop').hidden) $('#drop').classList.add('hover')
}
window.ondragleave = e => { if (!e.relatedTarget) $('#drop').classList.remove('hover') }
window.ondrop = e => {
  e.preventDefault()
  $('#drop').classList.remove('hover')
  if ($('#drop').hidden) return
  fileScan(e.dataTransfer.files.length === 1 ? e.dataTransfer.files[0] : null)
}
$('#base').oninput = () => {
  delete $('#base').dataset.applied
  $('#baseError').hidden = true
  $('#base').removeAttribute('aria-invalid')
  updateBaseControls()
}
$('#base').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) scan()
}
$('#applyBase').onclick = () => scan()
for (const name of ['root', 'subpath', 'custom']) {
  $('#' + name).onclick = () => {
    if (mode === name) return
    mode = name
    updateBaseControls()
    if (mode === 'custom' && !$('#base').value) {
      $('#base').focus()
      return
    }
    scan()
  }
}
$('#offline').onchange = () => scan()
$('#save').onclick = () => {
  const anchor = el('a')
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
  anchor.download = 'assettrail-report.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
}

function openDialog(title, content) {
  $('#dialogTitle').textContent = title
  $('#dialogBody').replaceChildren(...content)
  $('dialog').showModal()
  $('#dialogBody').scrollTop = 0
}
$('#help').onclick = () => openDialog(t('help'), [
  el('h3', t('inspect')), el('p', t('about')), el('h3', t('where')), el('p', t('modes')),
  el('h3', t('limits')), el('p', t('support'))
])
$('#license').onclick = () => openDialog(t('license'), [el('pre', LICENSES)])
$('#dismiss').onclick = () => $('dialog').close()
translate()
if (params.get('demo') === 'pages') showDemo(true)
if (params.get('demo') === 'files') showDemo(false)
