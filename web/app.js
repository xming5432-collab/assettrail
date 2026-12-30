import { describe } from '../src/messages.js'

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
  demo: ['Try a sample build', '试用示例项目'], license: ['Licenses', '开源许可'],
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
  edit: ['Choose another entry', '更换入口文件'], back: ['Back to index.html', '恢复默认入口'],
  inspect: ['How to check a build', '怎么检查构建包'],
  about: ['Select the finished build directory (often dist) or a standard ZIP up to 512 MiB. Put index.html at its root. This tool runs locally without loading your scripts or sending network requests.',
    '选择构建完成的目录（通常为 dist），或不超过 512 MiB 的标准 ZIP。将 index.html 放在顶层。检查时不会执行项目脚本，也不会发送网络请求。'],
  where: ['Choose a deployment location', '如何选择部署位置'],
  modes: ['Subfolder simulates a path such as example.com/game/. URLs starting with / can escape it. Site root simulates example.com/. “Require offline assets” flags remote URLs and missing fetch files as errors.',
    '子目录模拟 example.com/game/。以 / 开头的地址会跳出这个目录。网站根目录模拟 example.com/。开启“要求离线可用”会把外部引用和本地缺失的 fetch 文件列为错误。'],
  limits: ['What gets checked', '检查范围'],
  support: ['The scanner traces literal references through HTML, CSS, JavaScript, web manifests and local glTF / GLB models. It cannot infer arbitrary JavaScript expressions, import maps or server rewrites. A pass is not a runtime test. The JSON report includes file paths and URLs. Review it before sharing.',
    '工具从 HTML 入口追踪 CSS、JavaScript、Web 清单及 glTF / GLB 模型中的静态引用。无法推断任意脚本表达式、导入映射或服务器重写规则。通过检查后仍需实际运行。JSON 报告包含文件路径和网址，分享前请检查敏感内容。']
}

let lang = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
if (location.hash === '#zh' || location.hash === '#en') lang = location.hash.slice(1)
const t = key => words[key][lang === 'zh' ? 1 : 0]
let mode = 'subpath', entry = 'index.html', input, report, task, pages = [], filter = 'all', visible = 50

function translate() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = 'AssetTrail · ' + t('title')
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t)
  $('#langName').textContent = lang === 'zh' ? 'English' : '中文'
  $('#help').ariaLabel = t('help')
  $('#dismiss').ariaLabel = lang === 'zh' ? '关闭' : 'Close'
  if (report) render()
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
  box.append(el('p', hint, 'hint'))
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
  if (report) render()
  else $('#report').replaceChildren()
}
function clear(error) {
  task?.terminate()
  task = report = input = null
  pages = []
  entry = 'index.html'
  $('#zipInput').value = $('#folderInput').value = ''
  view(error)
}

const workerURL = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }))
function scan(next) {
  if (next) {
    input = next
    entry = 'index.html'
  }
  if (!input) return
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
    worker.postMessage({ input, options: { mode, entry, offline: $('#offline').checked } })
  } catch (e) { clear(t('problem') + e.message) }
}
function fileScan(file) {
  if (!file || !/\.zip$/i.test(file.name)) return clear(t('choose'))
  scan({ kind: 'zip', file, name: file.name })
}
$('#demo').onclick = () => {
  const bytes = Uint8Array.from(atob(DEMO_ZIP), c => c.charCodeAt(0))
  fileScan(new File([bytes], 'trailhead-demo.zip'))
}
$('#reset').onclick = $('#cancel').onclick = () => clear()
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
for (const name of ['root', 'subpath']) {
  $('#' + name).onclick = () => {
    if (mode === name) return
    mode = name
    for (const node of document.querySelectorAll('.seg button')) node.setAttribute('aria-pressed', String(node.id === mode))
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
