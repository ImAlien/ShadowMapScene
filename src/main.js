import { createRenderer } from './renderer.js'
import { createUI } from './ui.js'

const initial = {
  algorithm: 5,
  reference: 3,
  azimuth: 300,
  elevation: 42,
  resolution: 2048,
  bias: 4,
  normalBias: 0,
  receiverBias: 0,
  contactAA: true,
  minRadius: 2,
  depthLevel: 0,
  radius: 1.5,
  pcfRadius: 4,
  blurRadius: 7,
  bleed: 0.32,
  viewMode: 0,
  compare: false,
  split: 0,
  rotate: false,
}
const settings = { ...initial }
const canvas = document.querySelector('#scene')
const loading = document.querySelector('#loading')
async function start() {
  let ui
  const engine = await createRenderer(canvas, settings, () => ui?.move())
  ui = createUI(
    settings,
    () => {
      Object.assign(settings, initial)
      engine.preset(0)
    },
    engine.preset,
    engine.resize,
    engine.levelInfo
  )
  if (!engine.floatSupported) {
    for (const b of document.querySelectorAll(
      '[data-mode="4"],#algorithm [data-value="4"],#reference [data-value="4"]'
    )) {
      b.disabled = true
      b.title = '当前显卡缺少浮点渲染目标，暂不支持 VSM'
    }
  }
  engine.render()
  loading.remove()
  let last = performance.now(),
    measured = last,
    frames = 0
  function animate(time) {
    if (settings.rotate) {
      settings.azimuth = (settings.azimuth + Math.min(time - last, 100) * 0.018) % 360
      ui.tick()
    }
    if (time - measured >= 600) {
      ui.fps(Math.round((frames * 1000) / (time - measured)))
      frames = 0
      measured = time
    }
    frames++
    last = time
    engine.render()
    if (settings.viewMode >= 2) ui.diagnostics()
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
start().catch((error) => {
  console.error(error)
  loading.textContent =
    '加载失败，请使用支持 WebGL 2 的浏览器打开离线版 ShadowLab.html。' + error.message
})
