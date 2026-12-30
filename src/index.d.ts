import type { FileEntry } from './browser.js'
export * from './browser.js'
export function readFolder(path: string): Promise<FileEntry[]>
export function readBuild(path: string): Promise<FileEntry[]>
