# Why does my game load the .gltf file but fail on the .bin?

[Try the broken ZIP in your browser](https://xming5432-collab.github.io/assettrail/?demo=files&lang=en) · [Inspect the example files](../examples/broken)

A successful request for `peak.gltf` only tells you the browser found the model description. This example stores the triangle's vertex positions in a separate 36-byte file. The export included the JSON and left the geometry out of the ZIP.

## Work backward from the missing request

Open the browser's **Network** panel, reload your game and filter for `.bin`. Suppose you see a 404 for `/jam/models/peak.bin`. Which folder should contain it?

| File in the published build | Reference | Resolved path under `/jam/` |
| --- | --- | --- |
| [index.html](../examples/broken/index.html#L11) | `./scripts/main.js` | `/jam/scripts/main.js` |
| [scripts/main.js](../examples/broken/scripts/main.js#L2) | `new URL('../models/peak.gltf', import.meta.url)` | `/jam/models/peak.gltf` |
| [models/peak.gltf](../examples/broken/models/peak.gltf#L5) | `"uri": "peak.bin"` | `/jam/models/peak.bin` |

The last path starts from the model's directory. Putting `peak.bin` beside `index.html` still leaves the loader looking one level deeper. Copy the original binary beside `peak.gltf` or change the URI to the file's real location. Preserve case when packaging textures, too.

Some models embed their buffers. Check the actual URI before searching for a separate file. The [Khronos guide to glTF buffers](https://github.khronos.org/glTF-Tutorials/gltfTutorial/gltfTutorial_005_BuffersBufferViewsAccessors.html) shows both forms.

## Reproduce the 404 with Three.js and Vite

In a separate Vite build, we removed just [the 36-byte buffer](../examples/fixed/models/peak.bin). We tested with Vite 8.4.6, Three.js 0.180.0 and AssetTrail 0.2.0. We served the written build locally under `/jam/` in both cases, including the files left behind after the failed check.

| Observation | Buffer missing | Buffer restored |
| --- | --- | --- |
| Vite with the AssetTrail plugin | Failed at `models/peak.gltf:5:43` | Passed |
| Request for `/jam/models/peak.gltf` | 200 | 200 |
| Request for `/jam/models/peak.bin` | 404 | 200 |
| Three.js GLTFLoader | Failed to load buffer | Loaded 3 vertices |

To try this in a scratch Vite project, install `three` and [the AssetTrail plugin](../README.md#use-it-with-vite). Copy [peak.gltf](../examples/fixed/models/peak.gltf) to `public/models/peak.gltf`. Leave the binary out for the first build.

```js
// vite.config.js
import { defineConfig } from 'vite'
import { assetTrail } from 'assettrail/vite'

export default defineConfig({
  base: '/jam/',
  plugins: [assetTrail({ base: '/jam/' })]
})
```

Use this in the client entry module. It reads geometry without requiring a renderer.

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const url = import.meta.env.BASE_URL + 'models/peak.gltf'
const { scene } = await new GLTFLoader().loadAsync(url)
scene.traverse(node => {
  if (node.isMesh) console.log('Vertices', node.geometry.attributes.position.count)
})
```

Run `npm run build`. Even when the loader constructs the URL at runtime, AssetTrail checks the external references in the local glTF file. The trace can start at the model because the scanner cannot always infer the JavaScript path.

Copy the matching binary to `public/models/peak.bin`, rebuild and run `npm run preview`. Open the printed URL under `/jam/` and check the console for three vertices. Keep failed builds out of your deployment job.

The browser report below uses the original static example with only the buffer removed, so it also shows the full chain back to the HTML.

[![AssetTrail tracing a missing peak.bin through the sample ZIP](gltf-card.png)](https://xming5432-collab.github.io/assettrail/?demo=files&lang=en)

## Compare the two archives

In the [demo](https://xming5432-collab.github.io/assettrail/?demo=files&lang=en), find `models/peak.gltf:5` in the report. Click **Check fixed ZIP**. AssetTrail scans a second archive that adds `models/peak.bin`, changes `/art/peak.svg` to `./art/peak.svg` and fixes the letter case of `grid.svg`. Click **Check broken ZIP** to go back.

To repeat the check in a terminal, run these commands from the AssetTrail repository with Node.js 20 or newer.

```sh
npm ci
npm run build
node bin/assettrail.js dist/broken.zip --base /jam/
```

The first archive reports three errors and exits with status 1. Check the repaired export separately.

```sh
node bin/assettrail.js dist/fixed.zip --base /jam/
```

The second archive has seven files, six references and zero errors. For your game, check the final ZIP you plan to publish. Then load the scene in a browser to confirm it renders. A path check cannot verify that a buffer contains valid geometry or that a runtime loader uses the same URL.
