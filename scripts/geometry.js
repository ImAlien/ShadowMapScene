import fs from 'node:fs'
import { courtyard } from '../src/courtyard.js'

const bytes = fs.readFileSync('public/models/david.glb')
const geo = await courtyard(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
const { position, normal } = geo.attributes
console.log(position.count, 'vertices', geo.index.count / 3, 'triangles')
fs.mkdirSync('.work', { recursive: true })
const file = fs.openSync('.work/courtyard.bin', 'w')
for (const part of [
  new Uint32Array([position.count, geo.index.count / 3]),
  position.array,
  normal.array,
  geo.index.array,
]) {
  fs.writeSync(file, part)
}
fs.closeSync(file)
