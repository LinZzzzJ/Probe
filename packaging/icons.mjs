// Render the checked-in vector mark. Each ICO directory entry is an independent
// 32-bit PNG frame, selected by Windows for the requested DPI and icon size.
import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'

const file = (extension) => new URL('../public/probe.' + extension, import.meta.url)
const svg = readFileSync(file('svg'))
function render(size) {
  return new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: false },
  })
    .render()
    .asPng()
}

const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const dir = Buffer.alloc(6 + 16 * sizes.length)
dir.writeUInt16LE(1, 2)
dir.writeUInt16LE(sizes.length, 4)
let offset = dir.length
const images = sizes.map((size, index) => {
  const png = render(size)
  const entry = 6 + index * 16
  // The ICO convention encodes 256 as zero in the width / height bytes.
  dir[entry] = dir[entry + 1] = size % 256
  dir.writeUInt16LE(1, entry + 4)
  dir.writeUInt16LE(32, entry + 6)
  dir.writeUInt32LE(png.length, entry + 8)
  dir.writeUInt32LE(offset, entry + 12)
  offset += png.length
  return png
})
writeFileSync(file('ico'), Buffer.concat([dir, ...images]))
writeFileSync(file('png'), render(512))
