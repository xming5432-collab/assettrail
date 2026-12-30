# Contributing to AssetTrail

Start with a path you expect to work, or a broken path that the scanner missed. Include a minimal sample using original files or a tree of file names with a few lines of code. Redact credentials, private hosts and unpublished assets.

Use Node.js 20 or newer. Install dependencies with `npm ci`, run `npm test`, then build the offline app with `npm run build`. A browser smoke test is available through `npm run smoke`. Set `CHROMIUM_PATH` to an installed Chrome or Edge executable or install the matching browser with `npx --no-install playwright-core install chromium`.

## Continuous integration

After changing browser or scanner behavior, run `npm run site` to regenerate the self-contained `docs/index.html` served by GitHub Pages. Check the two sample links with `npm run smoke`. Keep demo links limited to the built-in samples and language. Never include a user's file name, custom URL or diagnostic report.

[The GitHub Actions example](docs/github-actions.example.yml) runs the local tests on Linux and Windows, checks both a portable ZIP and a GitHub Pages deployment, and tests the browser app in Chromium. To enable this in a fork, copy it to `.github/workflows/check.yml` with an account allowed to manage workflows. The example is inactive in this source distribution. No external model fixtures are required.

## Where to look

- `src/parse*.js` recognizes literal references without running a project. Positions are one-based in reports.
- `src/paths.js` resolves URLs against a synthetic deployment path. `src/audit.js` traces dependencies and records findings.
- `src/folder.js`, `src/zip.js` and `src/glb.js` implement the input adapters.
- `src/vite.js`, `bin/` and `web/` consume the same scan result.

For a new parser rule, add a test for a true finding and one for a lookalike that should be ignored. For a path change, cover both URL modes where relevant. Keep parsing independent of the network, avoid running project code, and explain known limitations in both READMEs. Keep an example small enough to review as text.

## Useful contributions

- Reproduce a path that behaves differently on a browser and in the scan. Include the origin, directory layout and the smallest relevant source snippet.
- Test build output from another engine and describe its loader conventions.
- Improve diagnostics in either language, including the proposed fix.

Use a focused pull request and describe the user-visible result. Contributions are licensed under the project's MIT license.
