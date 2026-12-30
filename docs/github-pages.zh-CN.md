# 排查 Vite 项目部署到 GitHub Pages 后的资源 404

[English](github-pages.md) · [打开出错的示例](https://xming5432-collab.github.io/assettrail/?demo=pages&lang=zh)

首页能打开，样式却丢了，应用也没启动。打开浏览器的**开发者工具 → 网络**，刷新页面，查看第一个加载失败的脚本或样式表。假设仓库从 `atlas` 改名为 `renamed`，构建文件里以 `/atlas/` 开头的地址仍会把请求发往旧目录。

| [示例构建](../examples/pages/index.html)中的位置 | 浏览器请求的路径 | 新项目下文件所在的路径 |
| --- | --- | --- |
| `index.html:6` | `/atlas/assets/style.css` | `/renamed/assets/style.css` |
| `index.html:11` | `/atlas/assets/app.js` | `/renamed/assets/app.js` |

## 修改 Vite 配置，重新构建

如果发布地址是 `https://octocat.github.io/renamed/`，在现有 Vite 配置中修改 `base`，保留原来的插件和其他配置。

```js
// vite.config.js
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/renamed/'
})
```

如果站点部署在域名根目录，`base` 应设为 `/`。具体规则见 [Vite 的 GitHub Pages 部署指南](https://cn.vite.dev/guide/static-deploy#github-pages)。

重新运行 `npm run build`。打开 [AssetTrail](https://xming5432-collab.github.io/assettrail/)，选择「指定地址」，填入实际的 Pages 发布地址，再选取刚生成的 `dist` 目录。确认资源请求都落在 `/renamed/` 下，再发布同一份构建产物，确保 `index.html` 位于发布目录顶层。

如果代码在运行时拼接地址，可以用 [Vite 的公共基础路径](https://cn.vite.dev/guide/build#public-base-path)。例如，加载 `public/levels/one.json` 时写成 `fetch(import.meta.env.BASE_URL + 'levels/one.json')`，再到浏览器的「网络」面板确认实际请求。

## 在本地复现

使用 Node.js 20 或更高版本，在 AssetTrail 仓库根目录运行 `npm ci` 安装依赖。接着分别执行下面两条命令。

```sh
node bin/assettrail.js examples/pages --base /renamed/ --lang zh
```

第一条命令报告两个 `outside-root` 错误，退出码为 1。

```sh
node bin/assettrail.js examples/pages --base /atlas/ --lang zh
```

换回原来的发布目录，同一份文件能通过检查，退出码为 0。报告中多出的第 3 条引用来自 `app.js` 导入的 `trail.js`。调整 `--base` 只会改变模拟地址。检查自己的项目时，请保持真实发布地址不变，重新构建后再测。

## 检查通过后仍有问题

AssetTrail 只读取本地文件，不会访问线上站点或执行项目代码。若首页本身就返回 404，可按 [GitHub 的排查指南](https://docs.github.com/zh/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites)核对最近一次部署、上传目录、DNS 和浏览器缓存。若脚本加载成功仍然白屏，先检查控制台的第一条报错，再核对运行时请求和第三方服务。

如果扫描结果与浏览器实际请求不符，欢迎[提交问题](https://github.com/xming5432-collab/assettrail/issues)，附上最小文件目录、部署路径和实际请求。分享前请移除凭据和私密查询参数。
