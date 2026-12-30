const messages = {
  'unresolved-fetch': [
    ['Fetch target absent from build', 'If the server supplies this URL at runtime, no local file is needed. Otherwise include it in the build.'],
    ['本地未找到 fetch 请求目标', '如果此地址由服务器动态提供，无需补文件。否则请将文件加入构建目录。']
  ],
  'missing-entry': [
    ['Entry file missing', 'Put the entry HTML at the archive root, or specify another entry.'],
    ['缺少入口文件', '将入口 HTML 放在压缩包顶层，或指定其他入口。']
  ],
  'missing-file': [
    ['Missing file', 'Add this file to the build or correct the path in the source.'],
    ['缺少文件', '将文件加入构建产物，或修改源文件中的引用路径。']
  ],
  'outside-root': [
    ['Outside the build folder', 'Use a relative URL. In Vite, set base to "./" for portable builds.'],
    ['路径超出构建目录', '使用相对路径。Vite 项目可将 base 设置为 "./" 后重新构建。']
  ],
  'case-mismatch': [
    ['Letter case differs', 'Match the exact spelling of the file, including the extension.'],
    ['文件名大小写不一致', '将引用改为磁盘上的实际文件名，注意扩展名的大小写。']
  ],
  'case-collision': [
    ['Conflicting file names', 'Rename one of these files before deploying to a case-insensitive system.'],
    ['文件名冲突', '在不区分大小写的系统中这两个文件会重名，请重命名其中一个。']
  ],
  'parse-error': [
    ['Could not parse file', 'Fix the syntax and scan again. Some references may be missing from this report.'],
    ['文件解析失败', '修复语法错误后重新检查。当前报告可能漏掉部分引用。']
  ],
  'scan-limit': [
    ['Scan limit reached', 'Some references were skipped. Try a smaller build or split large bundles.'],
    ['检查量超出限制', '部分引用未检查，请缩小构建目录或分割过大的文件。']
  ],
  'external-base': [
    ['External base URL', 'This document resolves relative URLs on a separate host. Verify the base element.'],
    ['外部基准网址', '此文档的相对地址将指向外部站点，请确认 base 标签。']
  ],
  'invalid-url': [
    ['Invalid asset URL', 'Use a web URL with forward slashes and valid percent encoding.'],
    ['无效资源地址', '使用正斜杠与有效的 URL 编码，避免使用本地磁盘路径。']
  ],
  'bare-import': [
    ['Unresolved bare import', 'Check your import map or bundle this dependency. Import maps are not evaluated.'],
    ['无法解析裸模块名', '请检查导入映射或打包此依赖。工具不会执行 import map。']
  ],
  'remote-url': [
    ['External dependency', 'Bundle this resource locally or allow network access by disabling offline mode.'],
    ['依赖外部资源', '将资源打包到本地，或关闭“要求离线可用”选项。']
  ]
}

export function describe(code, language = 'en') {
  const [title, hint] = messages[code][language === 'zh' ? 1 : 0]
  return { title, hint }
}
