import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { createCascades } from '../src/cascades.js'
import { views } from '../src/renderer.js'

function makeSun() {
  const sun = new OrthographicCamera(-11.3, 11.3, 11.3, -11.3, 0.1, 33.1)
  sun.position.z = 16.6
  return sun
}

function checkMargins(camera, maxX, depths, matrix, span) {
  for (const depth of depths) {
    for (const x of [-1, maxX]) {
      for (const y of [-1, 1]) {
        const p = new Vector3(x, y, 0).applyMatrix4(camera.projectionMatrixInverse)
        p.multiplyScalar(-depth / p.z)
          .applyMatrix4(camera.matrixWorld)
          .applyMatrix4(matrix)
        const margin = ((1 - Math.max(Math.abs(p.x), Math.abs(p.y))) * span) / 2
        assert.ok(margin >= 0.55, `only ${margin} m of margin at ${depth} m`)
      }
    }
  }
}

test('all visible frustum corners and PCSS taps fit, including the overlap and off-axis viewport', () => {
  const csm = createCascades()
  const camera = new PerspectiveCamera(43, 1, 0.04, 120)
  const sun = makeSun()
  const { splits, blendStarts, spans, matrices } = csm
  for (const [w, h, inset] of [
    [1280, 800, 330],
    [1920, 1080, 0],
    [390, 844, 0],
  ]) {
    const aspect = (w - inset) / h
    camera.fov =
      (2 * Math.atan(Math.tan((43 * Math.PI) / 360) * Math.max(1, 0.95 / aspect)) * 180) / Math.PI
    camera.setViewOffset(w, h, inset / 2, 0, w, h)
    let previous
    for (const [eye, target] of views) {
      camera.position.fromArray(eye)
      camera.lookAt(new Vector3(...target))
      for (const azimuth of [0, 1.2, 3, 5.24]) {
        sun.position.setFromSphericalCoords(16.6, 0.84, azimuth)
        sun.position.y += 2
        sun.lookAt(0, 2, 0)
        csm.update(camera, sun, 512, aspect)
        assert.ok(blendStarts.x < splits.x && splits.x < blendStarts.y && blendStarts.y < splits.y)
        assert.ok(spans.x < (aspect < 1 ? 12 : 11.3) && spans.x < spans.y && spans.y < 22.6)
        if (previous) assert.deepEqual(spans.toArray(), previous)
        previous = spans.toArray()
        const full = new Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
        for (let i = 0; i < 2; i++) {
          for (const k of [2, 6, 10, 14]) assert.equal(matrices[i].elements[k], full.elements[k])
          const depths = i === 0 ? [camera.near, splits.x] : [blendStarts.x, splits.y]
          checkMargins(camera, 1 - (2 * inset) / w, depths, matrices[i], spans.getComponent(i))
        }
      }
    }
  }
})

test('sub-texel moves preserve the cache and each snapped level can be invalidated independently', () => {
  const csm = createCascades()
  const camera = new PerspectiveCamera(43, 1.45, 0.04, 120)
  const sun = makeSun()
  const bound = [...csm.matrices]
  const update = () => csm.update(camera, sun, 1024, camera.aspect)
  assert.equal(update(), 3)
  assert.equal(update(), 0)
  camera.position.x = (0.25 * csm.spans.x) / 1024
  assert.equal(update(), 0)
  camera.position.x = (0.6 * csm.spans.x) / 1024
  assert.equal(update(), 1)
  camera.position.x = (0.6 * csm.spans.y) / 1024
  assert.equal(update(), 2)
  for (let i = 0; i < 2; i++) {
    assert.equal(csm.matrices[i], bound[i])
    assert.ok(Math.abs(bound[i].elements[12] + 2 / 1024) < 1e-10)
  }
  sun.rotation.y = 0.1
  assert.equal(update(), 3)
})

test('a cascade wider than the courtyard reuses the exact full-map projection', () => {
  const csm = createCascades()
  const camera = new PerspectiveCamera(43, 5, 0.04, 120)
  const sun = makeSun()
  camera.position.set(3, 4, 7)
  sun.lookAt(1, 2, 0)
  for (const size of [512, 4096]) {
    assert.equal(csm.update(camera, sun, size, camera.aspect), 3)
    const full = new Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
    for (let i = 0; i < 2; i++) {
      assert.equal(csm.spans.getComponent(i), sun.right - sun.left)
      assert.ok(csm.matrices[i].equals(full))
    }
  }
})
