import { Matrix4, OrthographicCamera, Vector2 } from 'three'

// The third cascade is the existing full-courtyard map. The two closer
// cameras use the same light view and depth range, cropping only its XY plane.
export function createCascades() {
  const cameras = [new OrthographicCamera(), new OrthographicCamera()]
  const matrices = [new Matrix4(), new Matrix4()]
  const spans = new Vector2()
  const splits = new Vector2(5.8, 10.5)
  const blendStarts = new Vector2()
  const viewToLight = new Matrix4()
  const candidate = new Matrix4()
  let lastResolution = 0

  // Return one dirty bit per target. Keep all objects bound to uniforms alive.
  function update(camera, sunCamera, resolution, visibleAspect) {
    camera.updateMatrixWorld()
    sunCamera.updateMatrixWorld()
    viewToLight.multiplyMatrices(sunCamera.matrixWorldInverse, camera.matrixWorld)
    const v = viewToLight.elements
    const fullSpan = sunCamera.right - sunCamera.left
    // setViewOffset places the optical axis at the centre of the unoccluded
    // viewport. The inspector's extra columns should not dilute its resolution.
    const tanY = 1 / camera.projectionMatrix.elements[5]
    const diagonalSq = tanY * tanY * (1 + visibleAspect * visibleAspect)
    let dirty = 0
    for (let i = 0; i < 2; i++) {
      const start = i === 0 ? camera.near : splits.x
      const end = splits.getComponent(i)
      blendStarts.setComponent(i, end - 0.14 * (end - start))
      const near = i === 0 ? camera.near : blendStarts.x

      // Enclose this slice in a sphere centred on the viewing axis. Equate
      // the distances to the near/far corners, capping at the far plane for
      // wide FOVs. Its radius stays constant while the camera rotates.
      const depth = Math.min(end, (near + end) * (1 + diagonalSq) * 0.5)
      const radius = Math.sqrt((end - depth) ** 2 + diagonalSq * end * end)
      // 5.5 m search at 5 degrees + normal bias fits inside 55 cm.
      // Reserve another 1.5 texels per side for snapping and bilinear reads.
      const span = Math.min(fullSpan, (2 * (radius + 0.55)) / (1 - 3 / resolution))
      const step = span / resolution
      const x = span === fullSpan ? 0 : Math.round((v[12] - depth * v[8]) / step) * step
      const y = span === fullSpan ? 0 : Math.round((v[13] - depth * v[9]) / step) * step
      spans.setComponent(i, span)

      const light = cameras[i]
      light.position.copy(sunCamera.position)
      light.quaternion.copy(sunCamera.quaternion)
      light.near = sunCamera.near
      light.far = sunCamera.far
      light.left = x - span / 2
      light.right = x + span / 2
      light.bottom = y - span / 2
      light.top = y + span / 2
      light.updateProjectionMatrix()
      light.updateMatrixWorld()
      candidate.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
      if (resolution !== lastResolution || !matrices[i].equals(candidate)) {
        matrices[i].copy(candidate)
        dirty |= 1 << i
      }
    }
    lastResolution = resolution
    return dirty
  }

  return { cameras, matrices, spans, splits, blendStarts, update }
}
