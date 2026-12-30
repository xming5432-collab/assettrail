# AssetTrail 网页资源检查器

**[在线检查构建包](https://xming5432-collab.github.io/assettrail/?lang=zh)** · [下载离线版](https://github.com/xming5432-collab/assettrail/releases/latest/download/AssetTrail.html) · [English](README.md) · MIT 许可证

GitHub Pages 部署成功却白屏，或 Three.js 场景缺了纹理？把构建目录或 ZIP 拖进 AssetTrail，在本机查看浏览器会请求的地址、代码行号和可用的修复建议。无需安装，文件不会上传。

**不用准备文件，先试两个例子**

- [GitHub Pages 仓库改名](https://xming5432-collab.github.io/assettrail/?demo=pages&lang=zh)，切换发布目录，观察同一个构建包怎样从两条错误变为全部通过。[查看 Vite 部署排查指南](docs/github-pages.zh-CN.md)
- [网页游戏缺少模型文件](https://xming5432-collab.github.io/assettrail/?demo=files&lang=zh)，从入口 HTML 追到 glTF 模型缺失的缓冲区文件，再点「检查修复后的 ZIP」，看三条错误全部消失。[用 Three.js 和 Vite 复现 404（英文）](docs/gltf.md#reproduce-the-404-with-threejs-and-vite)

[![打开中文版 AssetTrail](docs/preview-zh.png)](https://xming5432-collab.github.io/assettrail/?lang=zh)

发现误报或漏报，欢迎[提交最小复现示例](https://github.com/xming5432-collab/assettrail/issues/new?template=incorrect-finding.md)。如果它帮你避免了一次上线故障，也欢迎给项目点个 Star。

## 先试一下

双击打开 `AssetTrail.html`，选择「GitHub Pages 示例」。示例仓库从 `/atlas/` 改名为 `/renamed/`，脚本和样式仍指向旧目录。报告会列出浏览器请求的地址和文件所在地址。点击「切回 /atlas/」，同一个构建包会通过检查。

检查自己的项目时，选择「指定地址」，输入预计的发布目录，例如 `https://name.github.io/my-game/`，再选择构建目录或 ZIP。工具只模拟浏览器解析地址的过程，不访问目标网站。项目路径配置可参考 [Vite 部署指南](https://vite.dev/guide/static-deploy.html#github-pages)。

从源码生成离线版需要 Node.js 20 或更高版本。在项目目录执行以下命令。

```sh
npm ci
npm run build
```

打开 `dist/AssetTrail.html`，依次拖入 `dist/broken.zip` 和 `dist/fixed.zip`。保持「子目录」模式，前者会出现 3 个错误，后者全部通过。检查在本地浏览器的工作线程中进行，无需账号、服务器或网络连接。

也可以把 `dist/AssetTrail.html` 改名为 `index.html`，或直接把 [docs/index.html](docs/index.html) 作为静态页面部署到自己的 HTTPS 站点。无需数据库或后端。若服务器额外设置了内容安全策略，请确认它允许该页面运行内联脚本并通过 Blob URL 创建工作线程。

## 用样例验证本机处理

1. 先下载 [broken.zip](https://github.com/xming5432-collab/assettrail/releases/download/v0.2.0/broken.zip) 和 [fixed.zip](https://github.com/xming5432-collab/assettrail/releases/download/v0.2.0/fixed.zip)，再打开[在线检查器](https://xming5432-collab.github.io/assettrail/?lang=zh)，等页面加载完毕。
2. 打开浏览器开发者工具的「网络」面板，清空记录，将连接切换为「离线」。保持当前页面打开。
3. 在「子目录」模式下选择 `broken.zip`，应看到 3 个错误。点击「导出 JSON」，再点「重新选择」并打开 `fixed.zip`，应看到 0 个错误，仍可导出。检查网络记录后，恢复浏览器的网络连接。

[工作线程](web/worker.js)在内存里读取 ZIP，[导出代码](web/app.js#L398-L406)在本机生成下载文件。首次打开托管页面和访问外部链接需要网络。分享报告前，请检查其中的文件路径和网址。

## 跟踪错误

| 错误位置 | 原因 | 处理方法 |
| --- | --- | --- |
| `index.html:9` | `/art/peak.svg` 指向站点根目录 | 改为 `./art/peak.svg` |
| `styles/theme.css:6` | `Grid.svg` 的大小写与文件名不符 | 改为 `../art/grid.svg` |
| `models/peak.gltf:5` | 缺少模型的外部几何数据 | 补齐 `models/peak.bin` |

最后一个错误会显示完整引用链，方便回到源文件排查。

```text
index.html → scripts/main.js → models/peak.gltf → peak.bin
```

## 命令行与自动检查

[GitHub Actions 配置示例](docs/github-actions.example.yml)演示如何在持续集成中测试 AssetTrail。给其他项目接入时，安装本工具后，在构建完成与上传文件之间运行 `npx --no-install assettrail dist --base /my-game/` 即可。

在 AssetTrail 目录运行以下命令，把路径换成你的构建目录或压缩包。

```sh
node bin/assettrail.js examples/broken --lang zh
node bin/assettrail.js examples/pages --base /atlas/ --lang zh
node bin/assettrail.js ../game/dist --base https://name.github.io/my-game/ --lang zh
node bin/assettrail.js ../game/dist --lang zh --strict
node bin/assettrail.js ../game/game.zip --offline --json > report.json
node bin/assettrail.js ../site/dist --mode root --entry zh/index.html
```

| 参数 | 作用 |
| --- | --- |
| `--mode subpath` | 默认模式，模拟部署到 `example.org/game/` 等任意子目录。以 `/` 开头的资源路径可能跳出构建目录。 |
| `--mode root` | 模拟部署到 `example.org/`，从站点根目录解析绝对路径。 |
| `--base PATH_OR_URL` | 指定部署目录，与 `--mode` 二选一。输入完整 HTTP(S) 地址会同时检查同源绝对网址。只填路径时，带域名的网址均视为外部引用。 |
| `--entry PATH` | 指定 HTML 入口。若压缩包多套了一层目录，可使用 `dist/index.html`。 |
| `--offline` | 将外部资源和本地缺失的文件类 fetch 请求列为错误。无论是否启用，工具都不会访问这些网址。 |
| `--strict` | 警告也会导致检查失败。 |
| `--json` | 输出带版本号的报告，包括文件路径、行列号、引用链和可用的修改建议。 |
| `--lang zh` | 用中文显示命令行报告，默认语言为英文。 |

退出码 **0** 表示通过，**1** 表示问题达到失败条件，**2** 表示参数或输入有误。日志和 JSON 可能含有项目路径、网址及查询参数，分享之前请检查。

## 接入 Vite

在应用项目运行 `npm install -D github:xming5432-collab/assettrail#v0.2.0` 从 GitHub 安装。也可以在本项目运行 `npm pack`，再在应用项目里安装生成的文件，例如 `npm install -D ../assettrail/assettrail-0.2.0.tgz`。两种方式都会安装 `assettrail` 命令。

```js
// vite.config.js
import { defineConfig } from 'vite'
import { assetTrail } from 'assettrail/vite'

export default defineConfig({
  base: '/my-game/',
  plugins: [assetTrail({ base: 'https://name.github.io/my-game/', lang: 'zh' })]
})
```

Vite 的 `base` 用来生成资源路径，插件的 `base` 用来独立核对实际部署位置。想让构建包能放在任意子目录时，可以使用 Vite 的 `base: './'` 和 `assetTrail()`。部署地址应填写目录，不带文件名、账号密码、查询参数或片段。

插件在客户端 HTML 构建完成并写入磁盘后检查输出。发现错误会阻止构建成功。可按需加上 `strict: true` 或 `offline: true`。游戏需要平台提供的远程 SDK 时，保留默认网络策略即可。如果 Vite 完成后还有其他步骤会改文件，建议对最终 ZIP 再运行一次命令行检查。

## 在程序中使用

```js
import { audit, readBuild } from 'assettrail'

const report = await audit(await readBuild('./dist'), { base: '/my-game/' })
for (const issue of report.issues) {
  console.log(issue.code, issue.path, issue.line, issue.request, issue.expected)
}
```

浏览器应用可从 `assettrail/browser` 导入 `audit`、`readZip` 和 `readBrowserFolder`。自定义输入只需提供文件条目数组，每条包含用正斜杠分隔的相对路径 `path`、字节数 `size` 和返回 `Uint8Array` 的异步方法 `read()`。

## 检查范围与限制

- 支持 HTML 资源引用、内联样式与脚本、`srcset`、`base`、CSS 的导入与网址、静态模块导入、字面量动态导入、Worker、部分加载器、带文件扩展名的 fetch 和 `new URL(..., import.meta.url)`。
- 检查 Web 清单图标与截图，检查所有本地 glTF 和 GLB 2 模型的外部纹理与缓冲区。没有静态链接的模型会从自身开始追踪。
- 按磁盘上的实际大小写匹配。查询参数和片段不参与本地查找，修复建议中会保留它们。
- 服务端接口可能动态生成 JSON，因此默认把本地缺失的文件类 fetch 请求列为警告。运行时拼接路径、导入映射、自定义加载器路径、服务端重写、图片内容和远程可用性仍需实际验证。
- 支持使用 UTF-8 文件名的单卷、存储或 Deflate 压缩的 ZIP。压缩包上限 512 MiB，声明解压大小合计上限 2 GiB，最多 20,000 个条目。暂不支持加密、分卷和 ZIP64。按需读取，不将 ZIP 解压到磁盘。
- 文本单文件上限 8 MiB，GLB 单文件上限 256 MiB，总解析预算 64 MiB。超限时请查看警告，或启用 `--strict`。引用追踪上限为 64 层、100,000 条引用、20,000 个排队任务和 2,000 条诊断。追踪被截断时检查会失败。

## 测试与贡献

运行 `npm test` 执行本地测试。浏览器测试和参与方式见[贡献指南](CONTRIBUTING.md)。可选的 `npm run check:gltf` 会联网读取 [Khronos 固定版本样例](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models)中的四份 glTF 描述和文件列表。先检查完整清单，再逐个模拟缺失 14 个引用文件，核对报告中的路径。此命令不下载纹理或几何数据。

采用 [MIT 许可证](LICENSE)。离线版内置了第三方依赖的许可信息。
