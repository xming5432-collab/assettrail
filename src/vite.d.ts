import type { Plugin } from 'vite'

export interface AssetTrailOptions {
  /** Default checks for portability to a nested URL. */
  mode?: 'root' | 'subpath'
  /** Path relative to the build directory. Defaults to index.html. */
  entry?: string
  /** Fail when a remote asset is detected. */
  offline?: boolean
  /** Fail on warnings as well as errors. */
  strict?: boolean
  lang?: 'en' | 'zh'
}

export function assetTrail(options?: AssetTrailOptions): Plugin
