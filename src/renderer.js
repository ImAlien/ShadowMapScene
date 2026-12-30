import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { courtyard } from './courtyard.js'
import { createCascades } from './cascades.js'
import { hasCSM } from './pcss-modes.js'
import { casterVertex, fragment, fullscreen, gaussian, skyFragment, vertex } from './shaders.js'

function asset(path) {
  return window.packagedAssets?.[path] ?? './' + path
}
async function buffer(path) {
  const r = await fetch(asset(path))
  if (!r.ok) throw Error('无法加载 ' + path)
  return r.arrayBuffer()
}
async function texture(id) {
  const map = await new T.TextureLoader().loadAsync(asset('textures/' + id + '.jpg'))
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 6
  return map
}

export const views = [
  [
    [2.54, 3.19, 7.28],
    [0.23, 1.64, 0],
  ],
  [
    [1.14, 2.98, 2.99],
    [0, 2.77, 0],
  ],
  [
    [-2.25, 2.21, -2.35],
    [2.81, 1.98, -4.21],
  ],
  [
    [3.22, 4.87, 3.68],
    [0.97, 0.17, 0.19],
  ],
  [
    [3.3, 4.86, 3.81],
    [6.34, 5.38, 0.58],
  ],
]

function shader(vertexShader, fragmentShader, uniforms) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
    side: T.DoubleSide,
  })
}

export async function createRenderer(canvas, settings, onMove) {
  const gpu = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  gpu.autoClear = false
  const [model, ambient, coast, paving, pavingNormal, wall, wallNormal] = await Promise.all([
    buffer('models/david.glb'),
    buffer('ambient.bin'),
    new T.TextureLoader().loadAsync(asset('textures/coast.png')),
    ...['floor', 'floor-normal', 'travertine', 'travertine-normal'].map(texture),
  ])
  coast.wrapS = T.MirroredRepeatWrapping
  const geo = await courtyard(model)
  if (ambient.byteLength !== geo.attributes.position.count * 2)
    throw Error('场景结构已更新，请重新烘焙环境光')
  geo.setAttribute('ambient', new T.Uint8BufferAttribute(new Uint8Array(ambient), 2, true))

  const camera = new T.PerspectiveCamera(43, 1, 0.04, 120)
  const controls = new OrbitControls(camera, canvas)
  const minTarget = new T.Vector3(-7, 0.08, -5),
    maxTarget = new T.Vector3(7, 6, 7)
  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.maxPolarAngle = Math.PI * 0.498
  controls.minDistance = 0.56
  controls.maxDistance = 17
  controls.zoomSpeed = 0.82
  controls.addEventListener('start', onMove)
  function preset(id) {
    // Flush any inertial motion before snapping to a reproducible shot.
    controls.enableDamping = false
    controls.update()
    camera.position.fromArray(views[id][0])
    controls.target.fromArray(views[id][1])
    controls.update()
    controls.enableDamping = true
  }
  preset(0)

  const span = 22.6,
    rangeZ = 33
  const sunCamera = new T.OrthographicCamera(
    -span / 2,
    span / 2,
    span / 2,
    -span / 2,
    0.1,
    rangeZ + 0.1
  )
  const lightVP = new T.Matrix4(),
    sun = new T.Vector3(),
    focus = new T.Vector3(0, 2, 0)
  function createDepthTarget() {
    return new T.WebGLRenderTarget(1, 1, {
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      // The color attachment isn't written. A single channel keeps the cost
      // of the three independent framebuffers down at high resolutions.
      format: T.RedFormat,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    })
  }
  const shadow = createDepthTarget()
  const cascades = createCascades()
  const localMaps = [createDepthTarget(), createDepthTarget()]
  const levelMaps = [shadow, shadow, shadow]
  const depthMaterial = shader(casterVertex, 'void main(){ gl_FragColor=vec4(0.); }', {
    sun,
    casterInset: 0,
  })
  depthMaterial.colorWrite = false
  const floatSupported = gpu.extensions.has('EXT_color_buffer_float')
  const filter = gpu.extensions.has('OES_texture_float_linear') ? T.LinearFilter : T.NearestFilter
  const blurTargets = [0, 1].map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        depthBuffer: false,
        type: T.FloatType,
        format: T.RGFormat,
        magFilter: filter,
        minFilter: filter,
      })
  )
  const quad = new T.PlaneGeometry(2, 2)
  const blur = new T.Mesh(
    quad,
    shader(fullscreen, gaussian, {
      stepUV: new T.Vector2(),
      source: null,
      firstPass: true,
      radius: 4,
    })
  )
  blur.frustumCulled = false
  const sky = new T.Mesh(
    quad,
    shader(fullscreen, skyFragment, {
      sun,
      coast,
      world: camera.matrixWorld,
      invProjection: camera.projectionMatrixInverse,
    })
  )
  sky.frustumCulled = false
  sky.material.depthWrite = false
  const material = shader(vertex, fragment, {
    lightVP,
    sun,
    span,
    rangeZ,
    paving,
    pavingNormal,
    wall,
    wallNormal,
    depths: shadow.depthTexture,
    nearDepths: null,
    midDepths: null,
    nearVP: cascades.matrices[0],
    midVP: cascades.matrices[1],
    mapSpans: cascades.spans,
    splitEnds: cascades.splits,
    blendStarts: cascades.blendStarts,
    minRadius: 2,
    moments: null,
    resolution: 0,
    algorithm: 0,
    reference: 0,
    split: 0,
    bias: 0,
    receiverBias: 0,
    contactAA: true,
    pcfRadius: 0,
    lightRadius: 0,
    bleed: 0,
    viewMode: 0,
  })
  const world = new T.Mesh(geo, material)
  const preview = new T.Mesh(
    quad,
    shader(
      fullscreen,
      `
    varying vec2 coord;
    uniform sampler2D map;
    void main(){
      float d=texture2D(map,coord).r;
      float grey=d>=1.?0.:clamp(1.25-1.49*d,0.,1.);
      gl_FragColor=vec4(vec3(grey),1.);
    }
  `,
      { map: shadow.depthTexture }
    )
  )
  preview.frustumCulled = false
  let sizeKey = '',
    viewportWidth = 0
  function resize(inset) {
    const { clientWidth: w, clientHeight: h } = canvas
    const key = [w, h, inset, devicePixelRatio].join(',')
    if (sizeKey === key) return
    sizeKey = key
    viewportWidth = w - inset
    gpu.setPixelRatio(Math.min(devicePixelRatio, 1.75, 2560 / w))
    gpu.setSize(w, h, false)
    const aspect = (w - inset) / h
    camera.fov =
      (2 * Math.atan(Math.tan((43 * Math.PI) / 360) * Math.max(1, 0.95 / aspect)) * 180) / Math.PI
    camera.setViewOffset(w, h, inset / 2, 0, w, h)
  }
  let prevLight = '',
    prevBlur = '',
    localKey = ''
  function drawDepth(target, lightCamera, size) {
    target.setSize(size, size)
    // Unity Built-in directional normal bias is in this map's texels.
    // Each cascade covers a different width, even at equal resolution.
    const texelSize = (lightCamera.right - lightCamera.left) / size
    depthMaterial.uniforms.casterInset.value = settings.normalBias * texelSize
    world.material = depthMaterial
    gpu.setRenderTarget(target)
    gpu.clear()
    gpu.render(world, lightCamera)
    world.material = material
  }
  function useCascades() {
    return hasCSM(settings.algorithm) || (settings.compare && hasCSM(settings.reference))
  }
  function levelInfo() {
    return {
      widths: [cascades.spans.x, cascades.spans.y, span],
      splits: cascades.splits.toArray(),
    }
  }
  function updateShadows() {
    const { resolution: size, azimuth, elevation, algorithm, reference, compare, blurRadius } = settings
    const key = [size, azimuth, elevation, settings.normalBias].join(',')
    if (prevLight !== key) {
      prevLight = key
      const rad = Math.PI / 180
      sun.setFromSphericalCoords(1, (90 - elevation) * rad, azimuth * rad)
      sunCamera.position.copy(sun).multiplyScalar(16.6).add(focus)
      sunCamera.lookAt(focus)
      sunCamera.updateMatrixWorld()
      lightVP.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse)
      drawDepth(shadow, sunCamera, size)
    }
    // The far cascade doubles as the original full-scene shadow map. Camera
    // movement never changes the legacy PCSS depth samples in a comparison.
    if (useCascades()) {
      const aspect = viewportWidth / canvas.clientHeight
      const dirty = cascades.update(camera, sunCamera, size, aspect)
      for (let i = 0; i < localMaps.length; i++) {
        const full = cascades.spans.getComponent(i) === span
        levelMaps[i] = full ? shadow : localMaps[i]
        if (full) {
          localMaps[i].setSize(1, 1)
        } else if (localKey !== key || dirty & (1 << i)) {
          drawDepth(localMaps[i], cascades.cameras[i], size)
        }
      }
      material.uniforms.nearDepths.value = levelMaps[0].depthTexture
      material.uniforms.midDepths.value = levelMaps[1].depthTexture
      localKey = key
    } else if (localKey) {
      localKey = ''
      material.uniforms.nearDepths.value = null
      material.uniforms.midDepths.value = null
      // Dispose the large attachments when comparing only single-map modes.
      for (const target of localMaps) target.setSize(1, 1)
    }
    const blurKey = key + ',' + blurRadius
    if (algorithm === 4 || (compare && reference === 4)) {
      if (prevBlur === blurKey) return
      prevBlur = blurKey
      for (let i = 0; i < 2; i++) {
        const u = blur.material.uniforms
        blurTargets[i].setSize(size, size)
        u.radius.value = blurRadius
        u.firstPass.value = i === 0
        u.stepUV.value.set((1 - i) / size, i / size)
        u.source.value = i === 0 ? shadow.depthTexture : blurTargets[0].texture
        gpu.setRenderTarget(blurTargets[i])
        gpu.render(blur, camera)
      }
      material.uniforms.moments.value = blurTargets[1].texture
    } else if (prevBlur) {
      prevBlur = ''
      material.uniforms.moments.value = null
      for (const rt of blurTargets) rt.setSize(1, 1)
    }
  }
  function render() {
    controls.enabled = settings.viewMode !== 2
    controls.update()
    controls.target.clamp(minTarget, maxTarget)
    updateShadows()
    const u = material.uniforms
    for (const key of [
      'algorithm',
      'reference',
      'resolution',
      'pcfRadius',
      'minRadius',
      'bleed',
      'viewMode',
    ]) {
      u[key].value = settings[key]
    }
    u.bias.value = settings.bias * 0.001
    u.receiverBias.value = settings.receiverBias * 0.001
    u.contactAA.value = settings.contactAA
    u.lightRadius.value = Math.tan((settings.radius * Math.PI) / 180)
    u.split.value = settings.compare ? settings.split * gpu.getPixelRatio() : -1
    gpu.setRenderTarget(null)
    gpu.clear()
    if (settings.viewMode === 2) {
      const map = useCascades() ? levelMaps[settings.depthLevel] : shadow
      preview.material.uniforms.map.value = map.depthTexture
      const size = Math.min(canvas.clientHeight, viewportWidth)
      gpu.setViewport((viewportWidth - size) / 2, (canvas.clientHeight - size) / 2, size, size)
      gpu.render(preview, camera)
      gpu.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight)
    } else {
      if (settings.viewMode !== 1) gpu.render(sky, camera)
      gpu.render(world, camera)
    }
  }
  return { resize, preset, render, floatSupported, levelInfo }
}
