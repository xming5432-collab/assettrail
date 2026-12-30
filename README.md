# AssetTrail

**[Check a build in your browser](https://xming5432-collab.github.io/assettrail/)** · [Download offline](https://github.com/xming5432-collab/assettrail/releases/latest/download/AssetTrail.html) · [简体中文](README.zh-CN.md) · MIT

Catch the missing script that leaves a GitHub Pages site blank or the missing texture that breaks a Three.js scene. Drop a build folder or ZIP into AssetTrail. The check runs locally and shows the browser request, source line and suggested fix when a matching file exists.

**Try a real failure without installing anything**

- [GitHub Pages demo](https://xming5432-collab.github.io/assettrail/?demo=pages&lang=en) — switch between two deployment paths and see two errors disappear. [How to fix Vite asset 404s](docs/github-pages.md)
- [Web game demo](https://xming5432-collab.github.io/assettrail/?demo=files&lang=en) — trace a missing glTF buffer, then click **Check fixed ZIP** to see all three errors disappear. [How to find a missing .bin file](docs/gltf.md)

[![Open AssetTrail in your browser](docs/preview.png)](https://xming5432-collab.github.io/assettrail/)

Did it miss a path or flag a working file? [Send a minimal example](https://github.com/xming5432-collab/assettrail/issues/new?template=incorrect-finding.md). If it helped you catch a broken deploy, a star helps other maintainers find it.

## Try it

Open `AssetTrail.html` in a current desktop browser and select **GitHub Pages demo**. The example repository moved from `/atlas/` to `/renamed/`. The old build still points to the original directory, so two resources fail. Switch back to `/atlas/` to see the same build pass.

For your own project choose **Custom URL**, enter the intended directory such as `https://name.github.io/my-game/`, then select the finished folder or ZIP. The app simulates browser URL resolution without requesting the site. For a project site, check the [Vite GitHub Pages guide](https://vite.dev/guide/static-deploy.html#github-pages) when setting the build prefix.

To build the standalone file from source, use Node.js 20 or newer.

```sh
npm ci
npm run build
```

Open `dist/AssetTrail.html` directly. Drag in `dist/broken.zip` and then `dist/fixed.zip`. The first sample has three errors in Subfolder mode. The second has none. Files stay local. The app runs its checks in a worker and needs no web server, account or connection.

## Verify local processing with a sample

1. Download [broken.zip](https://github.com/xming5432-collab/assettrail/releases/download/v0.2.0/broken.zip) and [fixed.zip](https://github.com/xming5432-collab/assettrail/releases/download/v0.2.0/fixed.zip). Open the [browser app](https://xming5432-collab.github.io/assettrail/?lang=en) and let it finish loading.
2. In your browser's developer tools, open **Network**, clear the log and switch the connection to **Offline**. Keep the page open.
3. In **Subfolder** mode, choose `broken.zip`. Expect three errors. Click **Export JSON**, then **New scan** and choose `fixed.zip`. Expect zero errors and a working export. Check the request log, then restore the connection.

The [worker](web/worker.js) reads the ZIP in memory. The [export handler](web/app.js#L398-L406) creates a local download. Opening the hosted page and following external links use the network. Check file paths and URLs in the report before sharing it.

## Self-host the browser app

Copy just `dist/AssetTrail.html` to your static web server as `index.html`. You can also deploy the prebuilt [docs/index.html](docs/index.html) directly. Serve it as HTML over HTTPS. The page includes the scanner, sample ZIPs and the worker code. It needs no API, database or runtime dependencies. If the server adds a Content Security Policy, check that the page can run its inline code and create a worker from a blob URL.

To verify the deployment, open `?demo=files&lang=en` at your hosted path and click **Check fixed ZIP**. The error count should fall from three to zero.

## Follow a failure

```sh
node bin/assettrail.js examples/broken
```

| Source | Finding | Fix |
| --- | --- | --- |
| `index.html:9` | `/art/peak.svg` escapes the deployment folder | Use `./art/peak.svg` |
| `styles/theme.css:6` | `Grid.svg` differs in case | Use `../art/grid.svg` |
| `models/peak.gltf:5` | Missing external geometry buffer | Include `models/peak.bin` |

The last problem starts in a module. The report preserves the path through the build.

```text
index.html → scripts/main.js → models/peak.gltf → peak.bin
```

## Check a build in CI

The [GitHub Actions example](docs/github-actions.example.yml) shows the project's own offline checks. To add a check to another project after installing the package, run `npx --no-install assettrail dist --base /my-game/` after its build and before uploading the artifact.

Run from the AssetTrail checkout, replacing the final path with your output folder or ZIP.

```sh
node bin/assettrail.js ../game/dist --strict
node bin/assettrail.js examples/pages --base /atlas/
node bin/assettrail.js ../game/dist --base https://name.github.io/my-game/
node bin/assettrail.js ../game/game.zip --offline --json > report.json
node bin/assettrail.js ../website/dist --mode root --entry en/index.html
```

| Option | Behavior |
| --- | --- |
| `--mode subpath` | Default. Simulate an arbitrary nested path such as `example.org/game/`. Root-relative links can escape the folder. |
| `--mode root` | Simulate hosting at `example.org/`. A leading slash resolves from the build root. |
| `--base PATH_OR_URL` | Choose a deployment directory instead of `--mode`. A full HTTP(S) URL also checks absolute URLs on the same origin. A path alone treats absolute URLs with a host as external. |
| `--entry PATH` | Select a different HTML entry, including a ZIP wrapper like `dist/index.html`. |
| `--offline` | Flag remote resources and missing file-like fetch targets as errors. No network probes are performed in either mode. |
| `--strict` | Fail on warnings as well as errors. |
| `--json` | Print the versioned report with paths, 1-based locations, chains and available suggestions. |
| `--lang zh` | Print human-readable findings in Chinese. The default is English. |

Exit status **0** means the configured checks passed, **1** means findings failed the check, and **2** indicates invalid usage or unreadable input. Review URLs and paths before sharing diagnostic logs or JSON.

## Use it with Vite

[Reproduce a Three.js loading failure with Vite](docs/gltf.md#reproduce-the-404-with-threejs-and-vite). The model JSON loads successfully while its binary returns 404. Compare the plugin's build error with the browser requests and the repaired scene.

Install the tagged source in your project with `npm install -D github:xming5432-collab/assettrail#v0.2.0`. Alternatively run `npm pack` from this repository and install the generated tarball with `npm install -D ../assettrail/assettrail-0.2.0.tgz`. Both provide the `assettrail` CLI in the application's local bin directory.

```js
// vite.config.js
import { defineConfig } from 'vite'
import { assetTrail } from 'assettrail/vite'

export default defineConfig({
  base: '/my-game/',
  plugins: [assetTrail({ base: 'https://name.github.io/my-game/' })]
})
```

Vite's `base` generates URLs. The plugin's `base` is the expected destination, configured independently so an accidental change to Vite's setting can be caught. For portable bundles, use Vite `base: './'` and `assetTrail()`. Supply directory paths without a filename, user credentials, query string or fragment.

Use it on a written HTML client build. A missing file stops the build. Set `strict: true` to treat warnings as failures or `offline: true` to reject third-party resources. Keep the default network policy if the game intentionally uses an external SDK. For extra steps that change files after Vite finishes, run the CLI on the final archive.

## JavaScript API

```js
import { audit, readBuild } from 'assettrail'

const report = await audit(await readBuild('./dist'), { base: '/my-game/' })
for (const issue of report.issues) {
  console.log(issue.code, issue.path, issue.line, issue.request, issue.expected)
}
```

Browser integrations can import `audit`, `readZip` and `readBrowserFolder` from `assettrail/browser`. The core accepts an array of entries with a slash-separated relative `path`, byte `size` and an async `read()` returning a `Uint8Array`.

## Coverage and limits

- Trace HTML assets, inline styles and scripts, `srcset`, base URLs, CSS imports and URLs, static module imports, literal dynamic imports, workers, selected loader calls, file-like fetches and `new URL(..., import.meta.url)`.
- Check web manifest icons and screenshots. Inspect external images and buffers of every local glTF or GLB 2 model, including models loaded by a runtime-generated name. An unlinked model starts its own trace.
- Compare exact file names independently of host case sensitivity. Ignore query strings and fragments for local lookup. Preserve them in fixes.
- Server routes can supply files absent from a build. An unresolved file-like `fetch` is a warning by default. Dynamic expressions, import maps, custom loader paths, server rewrites, image contents and remote availability require separate testing.
- Read single-volume stored or deflated ZIPs with UTF-8 names. Limits are 512 MiB of archive data, 2 GiB combined declared expansion and 20,000 entries. Encrypted, split and ZIP64 archives are unsupported. The tool reads individual entries on demand and never extracts archives to disk.
- A text file over 8 MiB, a GLB over 256 MiB or exhausted 64 MiB parsing budget can cause incomplete checks. Review warnings or enable `--strict`. Dependency traces stop at depth 64, 100,000 references, 20,000 queued contexts or 2,000 findings. A truncated graph fails the check.

## Tests and contributions

Run `npm test` for local tests. See [CONTRIBUTING.md](CONTRIBUTING.md) for the browser test setup and ways to contribute. The optional `npm run check:gltf` fetches four pinned [Khronos sample manifests and file listings](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models). It checks each complete inventory, then removes each of 14 referenced files in memory and verifies the exact missing target. It downloads no textures or geometry.

Distributed under the [MIT license](LICENSE). The standalone app includes dependency notices in **Licenses**.
