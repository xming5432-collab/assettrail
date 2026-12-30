const JSON_CHUNK = 0x4e4f534a
const MAX_JSON = 16 * 1024 * 1024

/** Read GLB 2 metadata without copying embedded geometry or textures. */
export function glbJson(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u32 = offset => view.getUint32(offset, true)
  if (bytes.length < 20 || u32(0) !== 0x46546c67 || u32(4) !== 2) {
    throw new Error('Expected a glTF 2.0 binary (GLB) file')
  }
  if (u32(8) !== bytes.length) throw new Error('GLB file length mismatch')
  if (u32(16) !== JSON_CHUNK) throw new Error('GLB must start with a JSON chunk')
  const jsonLength = u32(12)
  if (jsonLength > MAX_JSON) throw new Error('GLB JSON chunk exceeds 16 MiB')
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw new Error('Incomplete GLB chunk header')
    const length = u32(offset)
    if (length % 4 || offset + 8 + length > bytes.length) throw new Error('Invalid GLB chunk length')
    if (offset > 12 && u32(offset + 4) === JSON_CHUNK) throw new Error('Duplicate GLB JSON chunk')
    offset += 8 + length
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength))
}
