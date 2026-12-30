# Fix Vite asset 404s on GitHub Pages

[简体中文](github-pages.zh-CN.md) · [Open the failing example](https://xming5432-collab.github.io/assettrail/?demo=pages&lang=en)

The HTML loads, but the page has no styles and the app never starts. Open **DevTools → Network**, reload, and inspect the first failed script or stylesheet. If the site moved from `/atlas/` to `/renamed/`, a leading slash still sends the browser to the old directory.

| Source in the [example build](../examples/pages/index.html) | Browser requests | File served under the new project |
| --- | --- | --- |
| `index.html:6` | `/atlas/assets/style.css` | `/renamed/assets/style.css` |
| `index.html:11` | `/atlas/assets/app.js` | `/renamed/assets/app.js` |

## Fix the build

For `https://octocat.github.io/renamed/`, set `base` in your existing Vite config. Keep your other options and plugins.

```js
// vite.config.js
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/renamed/'
})
```

For a site served at the domain root, use `/`. See [Vite’s GitHub Pages instructions](https://vite.dev/guide/static-deploy.html#github-pages).

Run `npm run build` again. In [AssetTrail](https://xming5432-collab.github.io/assettrail/), choose **Custom URL**, enter the actual Pages URL and select the new `dist` folder. Check that the requests stay under `/renamed/`, then publish that same folder with `index.html` at its top level.

If your code builds URLs at runtime, use [Vite’s public base path](https://vite.dev/guide/build.html#public-base-path). For example, load `public/levels/one.json` with `fetch(import.meta.env.BASE_URL + 'levels/one.json')`. Verify that request in the browser.

## Reproduce the diagnosis locally

From the AssetTrail repository root, use Node.js 20+ and install dependencies with `npm ci`. Run these checks separately.

```sh
node bin/assettrail.js examples/pages --base /renamed/
```

The first command reports two `outside-root` errors and exits with status 1.

```sh
node bin/assettrail.js examples/pages --base /atlas/
```

The same files pass at the original location with three references and exit status 0. The third reference is the import of `trail.js` from `app.js`. Changing `--base` only changes the simulation. Keep it set to the actual destination when checking your rebuilt app.

## When the scan passes

AssetTrail checks local files without fetching the site or running your code. For a homepage 404, check the latest Pages deployment, uploaded directory, DNS and browser cache using [GitHub’s troubleshooting guide](https://docs.github.com/en/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites). If scripts load successfully but the screen stays blank, inspect the first Console error and any runtime or third-party requests.

Found a mismatch between the scan and the browser? [Open an issue](https://github.com/xming5432-collab/assettrail/issues) with a minimal file tree, the deployment path and the observed request. Remove credentials and private query parameters first.
