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
