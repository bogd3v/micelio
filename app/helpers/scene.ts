// Models of the `scene` section (ADR 0006, section 6; ADR 0004 amendment of #246): binary glTF (.glb) only.

import { MODEL_MAX_BYTES } from '../islands/constants'

const GLB_PATH = /\.glb$/i
// 'glTF' as a little-endian uint32
const GLB_MAGIC = 0x46546C67
const GLB_VERSION = 2

/** Whether a URL (or path) names a `.glb` file: its parsed path ends in `.glb`, so `/api/x?.glb` does not. */
export function isGlbUrl(url: string): boolean {
  return URL.canParse(url, 'http://localhost') && GLB_PATH.test(new URL(url, 'http://localhost').pathname)
}

/** The URL the island may fetch: http(s), a `.glb`, resolved against the page. Anything else (`javascript:`, `data:`, another file type) is undefined. */
export function modelSource(value: string | null | undefined, base: string): URL | undefined {
  if (!value || !URL.canParse(value, base)) return undefined
  const url = new URL(value, base)
  return (url.protocol === 'https:' || url.protocol === 'http:') && isGlbUrl(url.pathname) ? url : undefined
}

/** Whether the bytes are a binary glTF 2: magic, version and a header length equal to the file's. */
export function isGlb(bytes: ArrayBuffer | Uint8Array): boolean {
  const view = bytes instanceof Uint8Array ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new DataView(bytes)
  return view.byteLength >= 12 && view.byteLength <= MODEL_MAX_BYTES && view.getUint32(0, true) === GLB_MAGIC && view.getUint32(4, true) === GLB_VERSION && view.getUint32(8, true) === view.byteLength
}

/** Most memory the accessors of a model may ask for (sparse ones and accessors with no data included), checked before Three.js parses it. */
const MODEL_MAX_ACCESSOR_BYTES = 64 * 1024 * 1024
/** Largest embedded image, in bytes and in pixels (a small file can decode to gigabytes). */
const IMAGE_MAX_BYTES = 8 * 1024 * 1024
const IMAGE_MAX_PIXELS = 4096 * 4096

const JSON_CHUNK = 0x4E4F534A
const BIN_CHUNK = 0x004E4942
const COMPONENT_BYTES: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const TYPE_ITEMS: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

interface GltfJson {
  accessors?: { count?: unknown, type?: unknown, componentType?: unknown, sparse?: { count?: unknown, indices?: { componentType?: unknown } } }[]
  buffers?: { uri?: unknown }[]
  bufferViews?: { buffer?: number, byteOffset?: number, byteLength?: number }[]
  images?: { uri?: unknown, bufferView?: number }[]
}

interface Chunks {
  json: GltfJson
  bin: Uint8Array
}

const UNREADABLE = 'unreadable glTF JSON'

// The chunks `GLTFBinaryExtension` of Three.js parses, or why the file is refused: the next header starts where the declared
// length ends (no padding) and the last BIN chunk is the body. A second JSON chunk is refused (glTF 2.0 allows one).
function chunksOf(bytes: ArrayBuffer): Chunks | string {
  const view = new DataView(bytes)
  let text: Uint8Array | undefined
  let bin = new Uint8Array(0)
  for (let offset = 12; offset + 8 <= view.byteLength;) {
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (start + length > view.byteLength) return UNREADABLE
    if (type === JSON_CHUNK) {
      if (text) return 'more than one JSON chunk'
      text = new Uint8Array(bytes, start, length)
    } else if (type === BIN_CHUNK) {
      bin = new Uint8Array(bytes, start, length)
    }
    offset = start + length
  }
  if (!text) return UNREADABLE
  let json: GltfJson | null
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the file is only known to hold valid JSON here: the shape and the types of its fields are not verified
    json = JSON.parse(new TextDecoder().decode(text)) as GltfJson | null
  } catch {
    return UNREADABLE
  }
  return json && typeof json === 'object' ? { json, bin } : UNREADABLE
}

/**
 * Width and height of a PNG or JPEG, from its header; undefined for any other format. A JPEG's frame header is searched for as
 * libjpeg searches for it (ITU-T T.81 B.1.1.2 and `next_marker`), never more strictly than a browser: Firefox also reads the
 * reserved markers (02 to BF, DE, DF, F0 to FD) as having no length and decodes the image, while Chromium and WebKit decode no
 * JPEG with one, so they are read as Firefox reads them. A JPEG with no frame header before EOI, SOS or its end gives no size and
 * `glbProblem()` leaves it to the byte cap: it declares no dimensions to decode, and refusing it would give the poster for a model
 * that renders without one broken texture.
 */
export function imageSize(image: Uint8Array): [number, number] | undefined {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength)
  if (image.length >= 24 && view.getUint32(0) === 0x89504E47 && view.getUint32(12) === 0x49484452) return [view.getUint32(16), view.getUint32(20)]
  if (image.length > 4 && view.getUint16(0) === 0xFFD8) {
    for (let offset = 2; offset < image.length;) {
      // Any byte before the next 0xFF is skipped, then the whole run of 0xFF (fill bytes).
      if (image[offset++] !== 0xFF) continue
      while (image[offset] === 0xFF) offset++
      const marker = image[offset++] ?? 0xD9
      if (marker === 0xD9 || marker === 0xDA) return undefined
      // No length follows: FF 00 (not a marker), TEM, the reserved markers, RST0 to RST7 and SOI.
      if (marker < 0xC0 || (marker >= 0xD0 && marker <= 0xD8) || marker === 0xDE || marker === 0xDF || (marker >= 0xF0 && marker <= 0xFD)) continue
      if (marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker)) {
        return offset + 7 <= image.length ? [view.getUint16(offset + 5), view.getUint16(offset + 3)] : undefined
      }
      if (offset + 2 > image.length) return undefined
      // A length of 0 or 1 counts as 2: the bytes of such a length are not 0xFF, so the search passes over them.
      offset += view.getUint16(offset)
    }
  }
  return undefined
}

// The bytes of a `data:` URL, as fetch() and <img> read them: `URL` drops what the browser drops (tabs, newlines, trailing
// spaces), then the fragment goes, the body is percent-decoded and, for `;base64`, read by atob() (forgiving base64).
// Undefined when the browser cannot read it either
function dataUrlBytes(url: string): Uint8Array | undefined {
  let binary: string
  try {
    const [href = ''] = new URL(url).href.split('#', 1)
    const comma = href.indexOf(',')
    if (comma < 0) return undefined
    const body = href.slice(comma + 1).replace(/%([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    binary = /; *base64 *$/i.test(href.slice(0, comma)) ? atob(body) : body
  } catch {
    return undefined
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// The bytes of a bufferView, from the buffer GLTFLoader.loadBuffer reads: `json.buffers[index]`, its `data:` URL or, for buffer 0
// without one, the BIN chunk. GLTFLoader caches a buffer under the text of its index, so `"0"` gets the BIN chunk once 0 has
// loaded it. Each buffer is decoded once. Undefined when there are no bytes to read
function viewReader(json: GltfJson, bin: Uint8Array): (view: NonNullable<GltfJson['bufferViews']>[number]) => Uint8Array | undefined {
  const decoded = new Map<object, Uint8Array | undefined>()
  function bufferBytes(index: number | undefined): Uint8Array | undefined {
    const buffer = index === undefined ? undefined : json.buffers?.[index]
    if (typeof buffer?.uri !== 'string') return String(index) === '0' ? bin : undefined
    if (!decoded.has(buffer)) decoded.set(buffer, dataUrlBytes(buffer.uri))
    return decoded.get(buffer)
  }
  return (view) => {
    // `||`, as GLTFLoader.loadBufferView writes it
    const start = view.byteOffset || 0
    return bufferBytes(view.buffer)?.subarray(start, start + (view.byteLength || 0))
  }
}

/**
 * Why a model must not be parsed, or undefined when it may be. Three.js allocates what the accessors say, even with no data behind
 * them, so a few hundred bytes of JSON can ask for gigabytes; embedded images can decode to far more than their size, so their caps
 * apply to the bytes that are decoded (a `bufferView` of any buffer, or else a `data:` URL); and anything
 * the file points to outside itself is refused. A file with more than one JSON chunk is refused, and the chunks checked are the ones
 * GLTFLoader parses. Runs on the raw bytes, before GLTFLoader.
 */
export function glbProblem(bytes: ArrayBuffer): string | undefined {
  const chunks = chunksOf(bytes)
  if (typeof chunks === 'string') return chunks
  const { json, bin } = chunks
  let total = 0
  for (const accessor of json.accessors ?? []) {
    const items = typeof accessor.type === 'string' ? TYPE_ITEMS[accessor.type] : undefined
    const component = typeof accessor.componentType === 'number' ? COMPONENT_BYTES[accessor.componentType] : undefined
    if (!items || !component || typeof accessor.count !== 'number' || !Number.isInteger(accessor.count) || accessor.count < 0) return 'invalid accessor'
    total += accessor.count * items * component
    if (accessor.sparse) {
      const indices = typeof accessor.sparse.indices?.componentType === 'number' ? COMPONENT_BYTES[accessor.sparse.indices.componentType] : undefined
      if (!indices || typeof accessor.sparse.count !== 'number' || !Number.isInteger(accessor.sparse.count) || accessor.sparse.count < 0) return 'invalid sparse accessor'
      total += accessor.sparse.count * (indices + items * component)
    }
    if (total > MODEL_MAX_ACCESSOR_BYTES) return `accessors ask for more than ${MODEL_MAX_ACCESSOR_BYTES} bytes`
  }
  for (const buffer of json.buffers ?? []) {
    if (buffer.uri !== undefined && !(typeof buffer.uri === 'string' && buffer.uri.startsWith('data:'))) return 'a buffer outside the file'
  }
  const viewBytes = viewReader(json, bin)
  for (const image of json.images ?? []) {
    const { uri, bufferView } = image
    if (uri !== undefined) {
      if (!(typeof uri === 'string' && uri.startsWith('data:'))) return 'an image outside the file'
      if (uri.length > IMAGE_MAX_BYTES * 2) return 'image too large'
    }
    const view = bufferView === undefined ? undefined : json.bufferViews?.[bufferView]
    if (uri === undefined && (!view || typeof view.byteLength !== 'number' || view.byteLength > IMAGE_MAX_BYTES)) return 'image too large'
    // A `bufferView` wins over a `uri`: `sceneEngine.ts` replaces the one with the bytes of the other
    const data = bufferView === undefined ? (typeof uri === 'string' ? dataUrlBytes(uri) : undefined) : view && viewBytes(view)
    if (!data) continue
    const size = imageSize(data)
    if (data.length > IMAGE_MAX_BYTES || (size && size[0] * size[1] > IMAGE_MAX_PIXELS)) return 'image too large'
  }
  return undefined
}
