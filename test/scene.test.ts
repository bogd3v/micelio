import { describe, expect, it, vi } from 'vitest'
import { bombGlb, buildGlb, noisePng, texturedGlb, triangleGlb } from '../e2e/fixtures/glb.mjs'
import { glbProblem, imageSize, isGlb, isGlbUrl, modelSource } from '../app/helpers/scene'
import { MODEL_MAX_BYTES } from '../app/islands/constants'
import { isCopyableMedia } from '../app/helpers/staticBuild'

/** A minimal binary glTF: the 12-byte header only (what the checks read). */
function glb(options: { magic?: number, version?: number, length?: number, size?: number } = {}): Uint8Array<ArrayBuffer> {
  const size = options.size ?? 12
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, options.magic ?? 0x46546C67, true)
  view.setUint32(4, options.version ?? 2, true)
  view.setUint32(8, options.length ?? size, true)
  return bytes
}

describe('isGlbUrl', () => {
  it('accepts .glb with an optional query, in any case', () => {
    for (const url of ['/uploads/a.glb', 'https://cdn.test/a/B.GLB', '/uploads/a.glb?updated=1']) expect(isGlbUrl(url), url).toBe(true)
  })

  it('refuses .gltf, other files and a .glb in the middle of the path', () => {
    for (const url of ['/uploads/a.gltf', '/uploads/a.png', '/uploads/a.glb/x', '/uploads/glb', '/uploads/a.glbx', 'https://cms.test/api/x?.glb', '/api/x?file=a.glb', '/api/x#.glb']) expect(isGlbUrl(url), url).toBe(false)
  })
})

describe('isGlb', () => {
  it('accepts a glTF 2 header whose length is the size of the file', () => {
    expect(isGlb(glb())).toBe(true)
    expect(isGlb(glb({ size: 400 }).buffer)).toBe(true)
  })

  it('refuses another magic, version or length, and a short or oversized file', () => {
    expect(isGlb(glb({ magic: 0x3C68746D }))).toBe(false)
    expect(isGlb(glb({ version: 1 }))).toBe(false)
    expect(isGlb(glb({ length: 99 }))).toBe(false)
    expect(isGlb(new Uint8Array(8))).toBe(false)
    expect(isGlb(glb({ size: MODEL_MAX_BYTES + 1 }))).toBe(false)
  })

  it('reads a view into a bigger buffer from its own offset', () => {
    const buffer = new Uint8Array(40)
    buffer.set(glb({ size: 16 }), 8)
    expect(isGlb(buffer.subarray(8, 24))).toBe(true)
    expect(isGlb(buffer.subarray(0, 16))).toBe(false)
  })
})

describe('isCopyableMedia', () => {
  it('copies images, video and audio by their type', () => {
    for (const type of ['image/png', 'image/svg+xml', 'video/mp4', 'audio/mpeg']) expect(isCopyableMedia(type, 'https://cms.test/uploads/a.bin', new Uint8Array(1)), type).toBe(true)
  })

  it('copies a .glb by its bytes, whatever type the host sends', () => {
    for (const type of ['model/gltf-binary', 'application/octet-stream', '']) expect(isCopyableMedia(type, 'https://cms.test/uploads/a.glb?x=1', glb()), type).toBe(true)
  })

  it('refuses a .glb that is not one, other types, and a .gltf', () => {
    expect(isCopyableMedia('model/gltf-binary', 'https://cms.test/uploads/a.glb', new TextEncoder().encode('<html>'))).toBe(false)
    expect(isCopyableMedia('text/html', 'https://cms.test/uploads/a.html', glb())).toBe(false)
    expect(isCopyableMedia('model/gltf+json', 'https://cms.test/uploads/a.gltf', glb())).toBe(false)
    expect(isCopyableMedia('application/json', 'https://cms.test/uploads/a.json', new TextEncoder().encode('{}'))).toBe(false)
  })
})

describe('modelSource', () => {
  const base = 'https://site.test/showcase'

  it('resolves http(s) .glb URLs against the page', () => {
    expect(modelSource('/_media/ab-m.glb', base)?.href).toBe('https://site.test/_media/ab-m.glb')
    expect(modelSource('https://media.test/a/m.glb?x=1', base)?.origin).toBe('https://media.test')
  })

  it('refuses other schemes, other files and nothing', () => {
    for (const value of ['javascript:alert(1).glb', 'data:model/gltf-binary;base64,AAAA', 'blob:https://site.test/x.glb', '/uploads/m.gltf', '/uploads/m.png', '', null, undefined]) {
      expect(modelSource(value, base), String(value)).toBeUndefined()
    }
  })
})

const bytes = (buffer: Buffer): ArrayBuffer => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
const POSITIONS = { componentType: 5126, type: 'VEC3' }

const JSON_TYPE = 0x4E4F534A
const BIN_TYPE = 0x004E4942

/** A chunk as it is written: the declared length is the length of `data`, and nothing is padded. */
function chunk(type: number, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8)
  head.writeUInt32LE(data.length, 0)
  head.writeUInt32LE(type, 4)
  return Buffer.concat([head, data])
}

function jsonChunk(gltf: object): Buffer {
  const text = JSON.stringify(gltf)
  return chunk(JSON_TYPE, Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4)))
}

/** A .glb made of these chunks, in this order. */
function glbOf(...chunks: Buffer[]): ArrayBuffer {
  const body = Buffer.concat(chunks)
  return bytes(Buffer.concat([glb({ length: 12 + body.length }), body]))
}

describe('glbProblem', () => {
  it('lets the fixtures through: a plain triangle and one with an embedded PNG', () => {
    expect(glbProblem(bytes(triangleGlb()))).toBeUndefined()
    expect(glbProblem(bytes(texturedGlb()))).toBeUndefined()
  })

  it('refuses a few hundred bytes whose accessors ask for gigabytes', () => {
    const bomb = bombGlb()
    expect(bomb.length).toBeLessThan(1000)
    expect(glbProblem(bytes(bomb))).toContain('accessors ask for more')
  })

  it('adds up the accessors, sparse ones included, against the cap', () => {
    const half = { ...POSITIONS, count: 2_000_000 }
    expect(glbProblem(bytes(buildGlb({ accessors: [half, half] })))).toBeUndefined()
    expect(glbProblem(bytes(buildGlb({ accessors: [half, half, half, half] })))).toContain('accessors ask for more')
    expect(glbProblem(bytes(buildGlb({ accessors: [{ ...POSITIONS, count: 3, sparse: { count: 50_000_000, indices: { componentType: 5125 } } }] })))).toContain('accessors ask for more')
  })

  it('refuses accessors it cannot size', () => {
    for (const accessor of [{ ...POSITIONS, count: -1 }, { ...POSITIONS, count: 1.5 }, { ...POSITIONS, count: '3' }, { componentType: 1, type: 'VEC3', count: 3 }, { componentType: 5126, type: 'VEC9', count: 3 }, { ...POSITIONS, count: 3, sparse: { count: 'x', indices: { componentType: 5125 } } }]) {
      expect(glbProblem(bytes(buildGlb({ accessors: [accessor] }))), JSON.stringify(accessor)).toContain('invalid')
    }
  })

  it('refuses buffers and images the file points to outside itself, and accepts data: URLs', () => {
    expect(glbProblem(bytes(buildGlb({ buffers: [{ uri: 'model.bin', byteLength: 3 }] })))).toBe('a buffer outside the file')
    expect(glbProblem(bytes(buildGlb({ buffers: [{ uri: 'data:application/octet-stream;base64,AAAA', byteLength: 3 }] })))).toBeUndefined()
    expect(glbProblem(bytes(texturedGlb({ imageUri: 'https://evil.example/x.png' })))).toBe('an image outside the file')
    expect(glbProblem(bytes(texturedGlb({ imageUri: 'data:image/png;base64,AAAA' })))).toBeUndefined()
  })

  it('refuses an embedded image that is too big in bytes or in pixels', () => {
    const huge = { images: [{ bufferView: 0 }], bufferViews: [{ buffer: 0, byteLength: 9 * 1024 * 1024 }] }
    expect(glbProblem(bytes(buildGlb(huge, Buffer.alloc(9 * 1024 * 1024))))).toBe('image too large')
    const png = noisePng(8, 8)
    png.writeUInt32BE(40_000, 16)
    png.writeUInt32BE(40_000, 20)
    expect(glbProblem(bytes(buildGlb({ images: [{ bufferView: 0 }], bufferViews: [{ buffer: 0, byteLength: png.length }] }, png)))).toBe('image too large')
    expect(glbProblem(bytes(buildGlb({ images: [{ bufferView: 3 }], bufferViews: [] })))).toBe('image too large')
  })

  it('refuses a file whose JSON chunk is broken or runs past the end', () => {
    const broken = Buffer.from(triangleGlb())
    broken.writeUInt32LE(99_999, 12)
    expect(glbProblem(bytes(broken))).toBe('unreadable glTF JSON')
    const text = Buffer.from(triangleGlb())
    text.fill(0x7B, 20, 24)
    expect(glbProblem(bytes(text))).toBe('unreadable glTF JSON')
  })

  it('refuses a file with more than one JSON chunk', () => {
    const fine = jsonChunk({ asset: { version: '2.0' } })
    const refused = jsonChunk({ asset: { version: '2.0' }, buffers: [{ uri: 'model.bin', byteLength: 3 }] })
    expect(glbProblem(glbOf(fine))).toBeUndefined()
    expect(glbProblem(glbOf(refused))).toBe('a buffer outside the file')
    for (const [first, second] of [[fine, refused], [refused, fine], [fine, fine]] as const) {
      expect(glbProblem(glbOf(first, second))).toBe('more than one JSON chunk')
    }
  })

  it('finds the chunks as three.js does, without padding between them', () => {
    const second = jsonChunk({ asset: { version: '1.0' } })
    // Three.js reads: one byte, 11 bytes, then `second`. Rounding lengths up to 4 reads instead: the one byte and its
    // padding, an empty chunk, then one chunk of an unknown type that covers `second`.
    const hiding = Buffer.alloc(8)
    hiding.writeUInt32LE(second.length, 0)
    hiding.writeUInt32LE(0x32535458, 4)
    const file = glbOf(
      jsonChunk({ asset: { version: '2.0' } }),
      chunk(0x31535458, Buffer.alloc(1)),
      chunk(0x01000000, Buffer.concat([Buffer.alloc(3), hiding])),
      second,
    )
    expect(glbProblem(file)).toBe('more than one JSON chunk')
  })

  it('reads embedded images from the last BIN chunk', () => {
    const small = noisePng(8, 8)
    const large = Buffer.from(small)
    large.writeUInt32BE(40_000, 16)
    large.writeUInt32BE(40_000, 20)
    const json = jsonChunk({ images: [{ bufferView: 0 }], bufferViews: [{ buffer: 0, byteLength: small.length }] })
    expect(glbProblem(glbOf(json, chunk(BIN_TYPE, large)))).toBe('image too large')
    expect(glbProblem(glbOf(json, chunk(BIN_TYPE, small), chunk(BIN_TYPE, large)))).toBe('image too large')
    expect(glbProblem(glbOf(json, chunk(BIN_TYPE, large), chunk(BIN_TYPE, small)))).toBeUndefined()
  })
})

const MAX_IMAGE_BYTES = 8 * 1024 * 1024

/** A small PNG whose header declares this size: harmless, and over the pixel cap from 4097 × 4096. */
function png(width = 8, height = 8) {
  const image = noisePng(8, 8)
  image.writeUInt32BE(width, 16)
  image.writeUInt32BE(height, 20)
  return image
}

const small = png()
const large = png(4100, 4100)
const dataUrl = (data: Buffer, header = 'data:image/png;base64'): string => `${header},${data.toString('base64')}`
const percent = (data: Buffer): string => [...data].map(byte => `%${byte.toString(16).padStart(2, '0')}`).join('')

/** `glbProblem()` of a file with these glTF fields and this BIN chunk. */
const problem = (gltf: object, bin?: Parameters<typeof buildGlb>[1]): string | undefined => glbProblem(bytes(buildGlb(gltf, bin)))

describe('glbProblem: the bytes of an image that are decoded', () => {
  it('applies the pixel cap to a data: image', () => {
    expect(problem({ images: [{ uri: dataUrl(large) }] })).toBe('image too large')
  })

  it('reads a data: URL as the browser does', () => {
    // One byte more than a multiple of 3, so that the base64 ends in `==`
    const padded = Buffer.concat([large, Buffer.alloc((4 - large.length % 3) % 3)])
    const base64 = padded.toString('base64')
    expect(base64.endsWith('==')).toBe(true)
    const spaced = `${base64.slice(0, 4)} ${base64.slice(4, 8)}\n${base64.slice(8, 12)}%0A%20\t${base64.slice(12).replaceAll('=', '%3D')}`
    const urls = {
      'percent-encoded': `data:image/png,${percent(large)}`,
      'newlines and tabs in a percent-encoded body': `data:image/png,\n%8\t9${percent(large).slice(3)}`,
      '%3D padding and whitespace': `data:image/png;base64,${spaced}`,
      ';BASE64': dataUrl(large, 'data:image/png; BASE64 '),
      'a fragment': `${dataUrl(large)}#t=1,2`,
    }
    for (const [name, uri] of Object.entries(urls)) expect(problem({ images: [{ uri }] }), name).toBe('image too large')
  })

  it('applies the byte cap to a data: image', () => {
    expect(problem({ images: [{ uri: dataUrl(Buffer.alloc(MAX_IMAGE_BYTES + 1)) }] })).toBe('image too large')
  })

  it('measures the bufferView of an image that also has a uri', () => {
    const images = [{ uri: dataUrl(small), bufferView: 0 }]
    expect(problem({ images, bufferViews: [{ buffer: 0, byteLength: large.length }] }, large)).toBe('image too large')
    // Three.js reads a length written as a string too
    expect(problem({ images, bufferViews: [{ buffer: 0, byteLength: String(large.length) }] }, large)).toBe('image too large')
    expect(problem({ images, bufferViews: [{ buffer: 0, byteLength: MAX_IMAGE_BYTES + 1 }] }, Buffer.alloc(MAX_IMAGE_BYTES + 4))).toBe('image too large')
  })

  it('measures an image in the buffer its bufferView names', () => {
    const images = [{ bufferView: 0 }]
    for (const buffer of [1, '1']) {
      const gltf = { images, buffers: [{ byteLength: small.length }, { uri: dataUrl(large) }], bufferViews: [{ buffer, byteLength: large.length }] }
      expect(problem(gltf, small), JSON.stringify(buffer)).toBe('image too large')
    }
    expect(problem({ images, buffers: [{ uri: dataUrl(large) }], bufferViews: [{ buffer: 0, byteLength: large.length }] }, small)).toBe('image too large')
    // Only buffer 0 is the BIN chunk
    expect(problem({ images, bufferViews: [{ buffer: 1, byteLength: large.length }] }, large)).toBeUndefined()
    // GLTFLoader caches a buffer as `buffer:0`: after the number 0 has loaded the BIN chunk, "0" reads it too
    const aliased = { images: [{ bufferView: 0 }, { bufferView: 1 }], bufferViews: [{ buffer: 0, byteLength: small.length }, { buffer: '0', byteOffset: small.length, byteLength: large.length }] }
    expect(problem(aliased, Buffer.concat([small, large]))).toBe('image too large')
    // What the BIN chunk holds is not the image's, and a buffer two images point into is decoded once
    const atobSpy = vi.spyOn(globalThis, 'atob')
    const shared = { images: [{ bufferView: 0 }, { bufferView: 0 }], buffers: [{ byteLength: large.length }, { uri: dataUrl(small) }], bufferViews: [{ buffer: 1, byteLength: small.length }] }
    expect(problem(shared, large)).toBeUndefined()
    expect(atobSpy).toHaveBeenCalledTimes(1)
    atobSpy.mockRestore()
  })

  it('accepts images within the caps from any source', () => {
    const view = { buffer: 1, byteLength: small.length }
    const accepted = {
      'base64 data: image': { images: [{ uri: dataUrl(small) }] },
      'percent-encoded data: image': { images: [{ uri: `data:image/png,${percent(small)}` }] },
      'data: image of exactly the byte cap': { images: [{ uri: dataUrl(Buffer.alloc(MAX_IMAGE_BYTES)) }] },
      'data: buffer': { images: [{ bufferView: 0 }], buffers: [{}, { uri: dataUrl(small) }], bufferViews: [view] },
      // Bytes that cannot be obtained are not a refusal: Three.js cannot read them either
      'data: URL with no comma': { images: [{ uri: 'data:image/png;base64' }] },
      'long data: URL with no comma': { images: [{ uri: `data:${'A'.repeat(MAX_IMAGE_BYTES + 1)}` }] },
      'data: URL with broken base64': { images: [{ uri: 'data:image/png;base64,@@@@' }] },
      'data: buffer with broken base64': { images: [{ bufferView: 0 }], buffers: [{}, { uri: 'data:;base64,@@@@' }], bufferViews: [view] },
      'a buffer that is not there': { images: [{ bufferView: 0 }], bufferViews: [view] },
      'a uri and a bufferView that is not there': { images: [{ uri: dataUrl(small), bufferView: 3 }] },
    }
    for (const [name, gltf] of Object.entries(accepted)) expect(problem(gltf, small), name).toBeUndefined()
  })
})

describe('imageSize', () => {
  it('reads PNG and JPEG headers, and nothing else', () => {
    expect(imageSize(noisePng(8, 4))).toEqual([8, 4])
    const jpeg = Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 11, 8, 0, 6, 0, 9, 3, 1, 0x11, 0])
    expect(imageSize(jpeg)).toEqual([9, 6])
    expect(imageSize(Uint8Array.from([0xFF, 0xD8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toBeUndefined()
    expect(imageSize(new TextEncoder().encode('RIFF....WEBPVP8 ........'))).toBeUndefined()
  })
})

describe('imageSize on the marker layouts libjpeg reads', () => {
  const SOI = [0xFF, 0xD8]
  const APP0 = [0xFF, 0xE0, 0, 4, 0, 0]
  /** A baseline frame header that declares a square of `side` pixels. */
  const frame = (side: number): number[] => [0xFF, 0xC0, 0, 11, 8, side >> 8, side & 0xFF, side >> 8, side & 0xFF, 1, 1, 0x11, 0]
  const SIDE = 4100
  const BIG = frame(SIDE)

  const FILL = [
    [...SOI, ...APP0, 0xFF, ...BIG],
    [...SOI, ...APP0, 0xFF, 0xFF, ...BIG],
    [...SOI, 0xFF, ...APP0, ...BIG],
    [...SOI, 0xFF, 0xFF, ...APP0, ...BIG],
  ]
  const BETWEEN = [
    [...SOI, ...APP0, 0x12, 0x34, ...BIG],
    [...SOI, ...APP0, 0xFF, 0x00, ...BIG],
    [...SOI, 0x00, ...APP0, ...BIG],
  ]
  const NO_LENGTH = [0x01, 0xD0, 0xD7, 0xD8].map(marker => [...SOI, ...APP0, 0xFF, marker, ...BIG])
  const SHORT = [0xFE, 0xE1].flatMap(marker => [0, 1].map(length => [...SOI, 0xFF, marker, 0, length, ...BIG]))
  // A marker with no length, two stray bytes and a COM segment that holds an 8x8 frame header: reading a length after the marker
  // lands on that header.
  const trap = (marker: number): number[] => [...SOI, 0xFF, marker, 0, 6, 0xFF, 0xFE, 0, 2 + frame(8).length, ...frame(8), ...BIG]
  const INSIDE = [trap(0x01)]
  // Both ends of each range of reserved markers: followed by bytes that, read as a length, cover the frame header, or by the trap.
  const RESERVED = [[0x02, 0xBF], [0xDE, 0xDF], [0xF0, 0xFD]].map(range =>
    range.flatMap(marker => [[...SOI, 0xFF, marker, 0, 2 + BIG.length, ...BIG], trap(marker)]))
  const [LOW = [], MIDDLE = [], HIGH = []] = RESERVED

  const sizes = (layouts: number[][]): unknown[] => layouts.map(layout => imageSize(Uint8Array.from(layout)))
  const big = (layouts: number[][]): unknown[] => layouts.map(() => [SIDE, SIDE])
  const problem = (layout: number[]): string | undefined =>
    glbProblem(bytes(buildGlb({ images: [{ bufferView: 0 }], bufferViews: [{ buffer: 0, byteLength: layout.length }] }, Buffer.from(layout))))

  it('reads the frame size after fill bytes', () => {
    expect(sizes(FILL)).toEqual(big(FILL))
  })

  it('reads the frame size after bytes between segments', () => {
    expect(sizes(BETWEEN)).toEqual(big(BETWEEN))
  })

  it('reads the frame size after markers that carry no length', () => {
    expect(sizes(NO_LENGTH)).toEqual(big(NO_LENGTH))
  })

  it('reads the frame size after a segment shorter than its length field', () => {
    expect(sizes(SHORT)).toEqual(big(SHORT))
  })

  it('does not take a frame header from inside a segment', () => {
    expect(sizes(INSIDE)).toEqual(big(INSIDE))
  })

  it('reads the frame size after the reserved markers 02 to BF', () => {
    expect(sizes(LOW)).toEqual(big(LOW))
  })

  it('reads the frame size after the reserved markers DE and DF', () => {
    expect(sizes(MIDDLE)).toEqual(big(MIDDLE))
  })

  it('reads the frame size after the reserved markers F0 to FD', () => {
    expect(sizes(HIGH)).toEqual(big(HIGH))
  })

  it('applies the pixel cap to every JPEG marker layout', () => {
    for (const layout of [...FILL, ...BETWEEN, ...NO_LENGTH, ...SHORT, ...INSIDE, ...RESERVED.flat()]) expect(problem(layout), String(layout)).toBe('image too large')
  })

  it('leaves a JPEG without a frame header to the byte cap', () => {
    const layouts = [
      [...SOI, ...APP0],
      // After EOI and after SOS nothing is a frame header: without the stop at either, the one behind it would be found.
      [...SOI, 0xFF, 0xD9, 0, 2, 0, ...BIG],
      [...SOI, 0xFF, 0xDA, 0, 2, 0, ...BIG],
      [...SOI, 0xFF, 0xE0, 0xFF, 0xFF, ...BIG],
      [...SOI, 0xFF, 0xFF, 0xFF],
      // Cut off at every byte up to the last one of the width.
      ...Array.from({ length: SOI.length + APP0.length + 9 }, (_, end) => [...SOI, ...APP0, ...BIG].slice(0, end)),
    ]
    for (const layout of layouts) {
      expect(imageSize(Uint8Array.from(layout)), String(layout)).toBeUndefined()
      expect(problem(layout), String(layout)).toBeUndefined()
    }
  })
})
