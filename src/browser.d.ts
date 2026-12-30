export interface FileEntry {
  path: string
  size: number
  read(): Promise<Uint8Array>
}

export interface BrowserFile {
  readonly name: string
  readonly webkitRelativePath?: string
  readonly size: number
  arrayBuffer(): Promise<ArrayBuffer>
}

export type Options = {
  entry?: string
  offline?: boolean
} & (
  | { mode?: 'root' | 'subpath'; base?: never }
  | { base: string; mode?: never }
)

export type Code = 'missing-entry' | 'missing-file' | 'case-mismatch' | 'case-collision'
  | 'outside-root' | 'bare-import' | 'external-base' | 'unresolved-fetch'
  | 'remote-url' | 'invalid-url' | 'parse-error' | 'scan-limit'

export interface Finding {
  code: Code
  severity: 'error' | 'warning'
  path: string
  chain: string[]
  line?: number
  column?: number
  kind?: string
  url?: string
  target?: string
  actual?: string
  suggestion?: string
  /** Simulated local request, present only when auditing a custom deployment. */
  request?: string
  /** Corrected deployment URL when an unambiguous target exists. */
  expected?: string
  detail?: string
}

export type Report = {
  schemaVersion: 1
  entry: string
  offline: boolean
  summary: {
    files: number
    bytes: number
    scanned: number
    references: number
    external: number
    errors: number
    warnings: number
  }
  origins: Record<string, number>
  issues: Finding[]
} & (
  | { mode: 'root' | 'subpath'; base?: never }
  | { mode: 'custom'; base: string }
)

export const MAX_ZIP_BYTES: number
export function normalizeBase(input: string): string
export function readZip(bytes: Uint8Array): Promise<FileEntry[]>
export function readBrowserFolder(files: ArrayLike<BrowserFile>): Promise<FileEntry[]>
export function audit(files: readonly FileEntry[], options?: Options): Promise<Report>
