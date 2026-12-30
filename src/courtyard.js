import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const { PI, sin, cos, ceil } = Math
const tau = PI * 2
const stone = 0,
  tile = 1,
  marble = 2,
  bronze = 3,
  clay = 4,
  leaf = 5,
  cloth = 6
const pale = 0xe3cdb1,
  light = 0xf4e3c9,
  honey = 0xceb292,
  umber = 0x936c4b
const gold = 0xc38b44,
  iron = 0x3e3930

// Join static geometry into one indexed draw. Both the offline ambient bake and
// the real-time light pass use these exact world coordinates and vertex order.
export async function courtyard(model) {
  let seed = 81248
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const pos = [],
    normals = [],
    colors = [],
    idx = []
  function add(mesh, tint, type) {
    if (!mesh.attributes.normal) mesh.computeVertexNormals()
    const n = mesh.attributes.position.count
    const p = mesh.attributes.position.array,
      norm = mesh.attributes.normal.array
    const offset = pos.length / 3
    for (let i = 0; i < n * 3; i++) {
      pos.push(p[i])
      normals.push(norm[i])
    }
    for (let i = 0; i < n; i++) colors.push(tint >> 16, (tint >> 8) & 255, tint & 255, type)
    if (mesh.index) {
      for (const i of mesh.index.array) idx.push(i + offset)
    } else {
      for (let i = 0; i < n; i++) idx.push(i + offset)
    }
  }

  function box(x, y, z, w, h, d, tint = pale, spacing = 0.15, type = stone, angle = 0) {
    const m = new T.BoxGeometry(w, h, d, ceil(w / spacing), ceil(h / spacing), ceil(d / spacing))
    add(m.rotateY(angle).translate(x, y, z), tint, type)
  }

  function grid(m, n, fn, tint, type, reverse = false) {
    const points = [],
      indices = []
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= m; i++) {
        points.push(...fn(i / m, j / n))
        const a = j * (m + 1) + i,
          b = a + 1,
          c = a + m + 1,
          d = c + 1
        if (i < m && j < n) {
          if (reverse) indices.push(a, c, b, b, c, d)
          else indices.push(a, b, c, b, d, c)
        }
      }
    const mesh = new T.BufferGeometry()
    mesh.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    add(mesh, tint, type)
  }

  function lathe(x, y, z, profile, tint = pale, type = stone, sides = 64) {
    const mesh = new T.LatheGeometry(
      profile.map(([h, r]) => new T.Vector2(r, h)),
      sides
    )
    add(mesh.translate(x, y, z), tint, type)
  }

  function disc(x, y, z, r, h, tint = pale, type = stone, edge = 0.012, sides = 96) {
    const e = Math.min(edge, h * 0.42)
    lathe(
      x,
      y,
      z,
      [
        [0, r - e],
        [e, r],
        [h - e, r],
        [h, r - e],
      ],
      tint,
      type,
      sides
    )
    const cap = new T.RingGeometry(0, r - e, sides, ceil(r / 0.065))
    add(cap.rotateX(-PI / 2).translate(x, y + h, z), tint, type)
  }

  // A broad stone terrace, with a stepped circular stylobate in the centre.
  add(new T.PlaneGeometry(16, 15, 232, 220).rotateX(-PI / 2).translate(0, 0, 0.45), 0xd6c3ac, tile)
  box(0, -0.42, 0.45, 16, 0.81, 15, honey, 0.55)
  disc(0, 0.002, 0, 1.96, 0.138, 0xcdb79c, stone, 0.018, 160)
  disc(0, 0.14, 0, 1.72, 0.14, pale, stone, 0.015, 160)
  disc(0, 0.28, 0, 1.51, 0.148, 0xe5d1b5, stone, 0.014, 160)
  for (const r of [1.295, 1.345]) {
    add(new T.RingGeometry(r, r + 0.013, 160).rotateX(-PI / 2).translate(0, 0.429, 0), 0x927044, bronze)
  }

  // The dark bands make very narrow contact shadows easy to identify.
  const plinth = (y, h, r, tint, type = stone) => box(0, y + h / 2, 0, r, h, r, tint, 0.061, type, 0.17)
  plinth(0.428, 0.105, 1.32, honey)
  plinth(0.533, 0.049, 1.235, light)
  plinth(0.582, 0.055, 1.145, umber)
  plinth(0.637, 0.025, 1.1, gold, bronze)
  plinth(0.662, 0.86, 1.066, 0xe1ceb5)
  plinth(1.522, 0.032, 1.094, gold, bronze)
  plinth(1.554, 0.056, 1.15, honey)
  plinth(1.61, 0.09, 1.276, light)
  plinth(1.7, 0.044, 1.215, 0xf4e7d1)
  if (model) {
    const { scene } = await new GLTFLoader().parseAsync(model, '')
    scene.updateMatrixWorld()
    scene.traverse((m) => {
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
      geo.rotateY(0.11).scale(1.92, 1.92, 1.92).translate(0, 1.742, 0)
      add(geo, 0xfff4e5, marble)
    })
  }

  const base = 0.36
  function column(x, z) {
    box(x, base + 0.085, z, 1.03, 0.17, 1.03, pale, 0.105)
    lathe(
      x,
      base,
      z,
      [
        [0.17, 0.474],
        [0.19, 0.49],
        [0.223, 0.485],
        [0.258, 0.445],
        [0.27, 0.392],
        [0.3, 0.387],
        [0.327, 0.43],
        [0.355, 0.439],
        [0.378, 0.421],
        [0.393, 0.37],
        [0.445, 0.353],
      ],
      light
    )
    const h0 = base + 0.396,
      h1 = 3.48,
      grooves = 20
    grid(
      grooves * 6,
      22,
      (u, v) => {
        const a = tau * u
        const fade = Math.min(1, 22 * v, 22 * (1 - v))
        const flute = Math.sqrt(Math.max(0, 1 - (2 * ((grooves * u) % 1) - 1) ** 2))
        const r = 0.356 - 0.052 * v + 0.013 * sin(v * PI) - 0.025 * flute * fade
        return [x + r * sin(a), h0 + (h1 - h0) * v, z + r * cos(a)]
      },
      pale,
      stone
    )
    lathe(
      x,
      h1,
      z,
      [
        [-0.02, 0.303],
        [0, 0.323],
        [0.028, 0.329],
        [0.048, 0.307],
        [0.09, 0.307],
        [0.102, 0.332],
        [0.13, 0.333],
        [0.132, 0.316],
        [0.155, 0.323],
        [0.18, 0.374],
        [0.234, 0.438],
        [0.269, 0.456],
        [0.3, 0.455],
      ],
      light
    )
    box(x, 3.836, z, 0.951, 0.12, 0.951, pale)
    box(x, 3.922, z, 1.01, 0.056, 1.01, light)
  }

  const span = 3.38,
    back = -4.54
  function arch(x, z, side) {
    // Each radial voussoir has independent faces, including its reveal.
    const place = (w, h, d) => (side ? [x + d, h, z - w] : [x + w, h, z + d])
    const parts = 17,
      start = 3.95,
      r0 = 1.3,
      r1 = 1.625
    for (let i = 0; i < parts; i++) {
      const k = i === 8,
        a0 = (PI * i) / parts,
        a1 = (PI * (i + 1)) / parts
      const tint = [pale, 0xd9c3a8, 0xe9d5bb, 0xe0c8a8][i % 4]
      const depth = k ? 0.455 : 0.398
      const point = (u, r, w) => place(cos(u) * r, start + sin(u) * r, w)
      const curve = (u) => a0 + 0.002 + u * (a1 - a0 - 0.004)
      const inner = k ? r0 - 0.093 : r0,
        outer = k ? r1 + 0.02 : r1
      grid(4, 7, (u, v) => point(curve(u), inner, (v * 2 - 1) * depth), tint, stone, true)
      for (const sign of [-1, 1]) {
        grid(
          4,
          3,
          (u, v) => point(curve(u), inner + v * (outer - inner), sign * depth),
          tint,
          stone,
          sign > 0
        )
        grid(
          3,
          3,
          (u, v) => point(curve(u), inner + 0.047 + v * 0.058, sign * (depth + 0.035 * sin(PI * v))),
          light,
          stone,
          sign > 0
        )
        grid(
          2,
          4,
          (u, v) => point(curve((sign + 1) / 2), inner + u * (outer - inner), (v * 2 - 1) * depth),
          honey,
          stone,
          sign > 0
        )
      }
    }
    // Spandrels around the arch.
    for (const s of [-1, 1]) {
      const edge = (u) => {
        const w = span * (u - 0.5)
        return Math.sqrt(Math.max(0, r1 * r1 - w * w))
      }
      grid(
        64,
        9,
        (u, v) => place(span * (u - 0.5), start + edge(u) * (1 - v) + 1.72 * v, s * 0.333),
        honey,
        stone,
        s < 0
      )
    }
    const beam = (y, h, width, color) => {
      const [a, b, c] = place(0, y, 0)
      box(a, b, c, side ? width : span, h, side ? span : width, color, 0.19)
    }
    beam(5.71, 0.14, 0.81, pale)
    beam(5.82, 0.09, 0.98, light)
    beam(5.965, 0.21, 0.87, pale)
    beam(6.11, 0.08, 1.06, honey)
    beam(6.2, 0.115, 1.18, light)
  }
  for (let i = 0; i < 3; i++) {
    box(0, 0.06 + 0.12 * i, back - 0.43 + 0.27 * (2 - i), 15.7, 0.12, 2.28, pale, 0.12)
    box(6.91 - 0.25 * (2 - i), 0.06 + 0.12 * i, 0.55, 2.02, 0.12, 8.98, pale, 0.13)
  }
  for (let i = -2; i <= 2; i++) {
    column(i * span, back)
    if (i !== 2) arch((i + 0.5) * span, back, false)
  }
  for (let i = 1; i <= 2; i++) {
    column(2 * span, back + i * span)
    arch(2 * span, back + (i - 0.5) * span, true)
  }
  // The spandrels have front and back faces. Close the two exposed ends of
  // the arcade so the backs of the voussoirs cannot show through the wall.
  const cap = new T.PlaneGeometry(0.666, 1.69, 8, 20)
  add(cap.clone().translate(2 * span, 3.95 + 1.69 / 2, back + 2 * span), honey, stone)
  add(cap.rotateY(-PI / 2).translate(-2 * span, 3.95 + 1.69 / 2, back), honey, stone)
  // A free-standing pair of columns and a timber pergola on the west side.
  for (const z of [-1.16, 2.22, 5.6]) {
    box(-5.35, 0.09, z, 1.55, 0.18, 1.55, honey, 0.09)
    box(-5.35, 0.27, z, 1.28, 0.18, 1.28, pale, 0.09)
    column(-5.35, z)
  }
  box(-5.35, 4.06, 2.22, 0.66, 0.22, 8.35, honey)
  box(-5.35, 4.24, 2.22, 0.82, 0.14, 8.5, pale)
  box(-7.6, 4.1, 2.22, 0.38, 0.32, 8.5, umber)
  for (let j = 0; j < 19; j++) box(-6.23, 4.44, -1.8 + j * 0.45, 4, 0.26, 0.135, 0x9c724d, 0.26, clay)

  function railing(x, z, length, side, y = 0) {
    const element = (u, h, a, b, c, color, type = stone) =>
      box(
        x + (side ? 0 : u),
        y + h,
        z + (side ? u : 0),
        side ? c : a,
        b,
        side ? a : c,
        color,
        0.18,
        type
      )
    element(0, 0.115, length, 0.23, 0.44, honey)
    element(0, 0.255, length, 0.07, 0.51, light)
    element(0, 0.93, length, 0.081, 0.105, iron, bronze)
    element(0, 0.374, length, 0.038, 0.054, iron, bronze)
    const posts = Math.round(length / 2.7)
    for (let i = 0; i <= posts; i++) {
      const u = (i / posts - 0.5) * length
      element(u, 0.6, 0.31, 0.72, 0.31, pale)
      element(u, 0.95, 0.366, 0.099, 0.366, honey)
      element(u, 1.037, 0.41, 0.075, 0.41, light)
      if (i === posts) break
      for (let j = 1; j < 14; j++) {
        const p = u + (j * length) / posts / 14
        element(p, 0.61, 0.033, 0.64, 0.033, iron, bronze)
        element(p, 0.78, 0.061, 0.055, 0.061, gold, bronze)
      }
    }
  }
  railing(0, -5.58, 15.6, false, 0.36)
  railing(-7.68, 0.46, 11.4, true)
  railing(0, 7.65, 15.4, false)
  railing(7.62, 0.46, 11.4, true)

  // Glazed amphorae, with individual curved leaves.
  function planter(x, z, s, y = 0) {
    const pot = (a, tint) =>
      lathe(
        x,
        y,
        z,
        a.map(([h, r]) => [s * h, s * r]),
        tint,
        clay,
        48
      )
    pot(
      [
        [0, 0.24],
        [0.05, 0.255],
        [0.08, 0.235],
        [0.13, 0.25],
        [0.33, 0.361],
        [0.48, 0.402],
        [0.605, 0.394],
        [0.69, 0.353],
        [0.736, 0.3],
        [0.794, 0.289],
        [0.809, 0.333],
        [0.866, 0.337],
        [0.88, 0.314],
        [0.874, 0.277],
        [0.77, 0.27],
      ],
      0xbb643b
    )
    pot(
      [
        [0.535, 0.406],
        [0.561, 0.403],
      ],
      0xe39f63
    )
    pot(
      [
        [0.578, 0.401],
        [0.586, 0.399],
      ],
      0xf6b982
    )
    disc(x, y + s * 0.73, z, 0.281 * s, 0.051 * s, 0x513324, clay)
    for (let i = 0; i < 69; i++) {
      const a = i * 2.4,
        f = i / 69
      const l = (0.62 + 0.51 * random()) * s,
        w = (0.035 + 0.057 * random()) * s
      const bend = 0.46 + 2.4 * f
      const tint = [0x49633c, 0x667542, 0x70864b, 0x435b38, 0x849154][i % 5]
      grid(
        2,
        8,
        (u, v) => {
          const t = (2 * u - 1) * w * (1 - v ** 3),
            b = bend * v
          const r = 0.085 * s + (l * (1 - cos(b))) / bend + 0.28 * Math.abs(t)
          return [
            x + r * sin(a) + t * cos(a),
            y + s * 0.754 + (l * sin(b)) / bend,
            z + r * cos(a) - t * sin(a),
          ]
        },
        tint,
        leaf
      )
    }
  }
  planter(-3.78, -1.54, 1.18)
  planter(-3.13, -2.61, 0.79)
  planter(3.34, -2.82, 1.13)
  planter(5.03, 1.85, 1.4)
  planter(-4.73, 3.39, 1.33)

  // Suspended, pleated red dyed linen. Gold piping follows the folds.
  function banner(x, z, length) {
    const shape = (u, v, offset) => {
      const a = tau * u
      const depth =
        0.062 * sin(5 * a + v) + 0.024 * sin(8 * a - 2 * v) + 0.16 * v * sin(2 * a + v) + 0.09 * v
      return [
        x + 0.95 * (u - 0.5) + 0.08 * v * v,
        5.99 - v * (length - 0.09 * cos(a) + 0.028 * sin(5 * a)),
        z + depth + offset,
      ]
    }
    grid(66, 32, (u, v) => shape(u, v, 0), 0xb23c24, cloth, true)
    for (const u0 of [0.053, 0.936])
      grid(1, 32, (u, v) => shape(u0 + 0.011 * u, v, 0.005), gold, cloth, true)
    for (const v0 of [0.924, 0.952])
      grid(66, 1, (u, v) => shape(u, v0 + 0.008 * v, 0.005), gold, cloth, true)
    box(x, 6.02, z, 0.994, 0.061, 0.077, gold, 0.12, bronze)
  }
  banner(-3.38, back + 0.61, 3.9)
  banner(3.38, back + 0.61, 3.9)

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('paint', new T.Uint8BufferAttribute(colors, 4, true))
  geometry.setIndex(idx)
  return geometry
}
