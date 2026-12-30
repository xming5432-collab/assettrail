import type { Plugin } from 'vite'
import type { Options } from './browser.js'

/** Use base to check the expected deployment independently of Vite's base. */
export type AssetTrailOptions = Options & {
  /** Fail on warnings as well as errors. */
  strict?: boolean
  lang?: 'en' | 'zh'
}

export function assetTrail(options?: AssetTrailOptions): Plugin
