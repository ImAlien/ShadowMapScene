import { hasCSM, isImproved, isPCSS, pcssMode } from './pcss-modes.js'

const paths = {
  compare: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 2v20M6 8h3M6 12h3M6 16h3"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  shrink: '<path d="M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5"/>',
  panel: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M15 4v16M18 8v3"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8Z M2 12l10 5 10-5M2 16l10 5 10-5"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2.5 7M3 4v7h7"/>',
  sliders:
    '<path d="M5 3v3m0 4v11M12 3v11m0 4v3m7-18v5m0 4v9"/><circle cx="5" cy="8" r="2"/><circle cx="12" cy="16" r="2"/><circle cx="19" cy="10" r="2"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  camera:
    '<path d="M3 7h3l2-3h8l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
  eye: '<path d="M1.5 12s3.5-7 10.5-7 10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/>',
  caret: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  drag: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4"/>',
  left: '<rect x="5" y="2" width="14" height="20" rx="7"/><path fill="currentColor" d="M6 10h6V3Q6 3 6 10Z"/>',
  right:
    '<rect x="5" y="2" width="14" height="20" rx="7"/><path fill="currentColor" d="M18 10h-6V3Q18 3 18 10Z"/>',
  wheel: '<rect x="5" y="2" width="14" height="20" rx="7"/><path stroke-width="3" d="M12 7v3"/>',
}
const icon = (id, size = 18) =>
  `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[id]}</svg>`
const logo = `<svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
  <defs><clipPath id="disk"><circle cx="20" cy="20" r="18"/></clipPath>
    <linearGradient id="gold" x1=".25" y1="0" x2=".76" y2="1">
      <stop stop-color="#ffdf9a"/><stop offset="1" stop-color="#ffa430"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#disk)" fill="url(#gold)" transform="rotate(-35 20 20)">
    <path d="M1 0h38v19H1zm0 21h38v4H1zm0 6h38v3H1zm0 5h38v2H1zm0 4h38v2H1z"/>
  </g></svg>`
const algorithms = [
  ['无阴影', '关闭阴影', '仅显示材质、光照和烘焙的环境遮蔽。'],
  ['Hard', '硬阴影', '对阴影贴图做单次深度比较。降低分辨率，可以观察到边缘的锯齿。'],
  ['PCF', '百分比过滤', '在固定半径内对多次深度比较的结果求平均，平滑阴影边缘。'],
  ['PCSS', '接触硬化', '按遮挡物距离调整半影。可分别切换 CSM 和改进版 PCSS。'],
  ['VSM', '方差阴影', '对深度的一阶矩和二阶矩做高斯过滤，再估算可见度。可观察漏光现象。'],
]
const choices = new Map([
  ...[0, 1, 2, 4].map((i) => [i, algorithms[i][0]]),
  [pcssMode(false, false), '原版 PCSS'],
  [pcssMode(false, true), '改进版 PCSS'],
  [pcssMode(true, false), 'CSM + 原版 PCSS'],
  [pcssMode(true, true), 'CSM + 改进版 PCSS'],
])
const cameras = ['庭院全景', '雕像特写', '柱廊侧视', '台阶俯视', '檐口细节']
const modes = ['场景渲染', '仅看阴影', '深度贴图', '级联分区']

function feature(id, label, help) {
  return `<div class="feature" title="${help}">
    <span>${label}</span>
    <button role="switch" id="left-${id}" data-side="reference" data-feature="${id}" aria-label="左侧${label}">左<i></i></button>
    <button role="switch" id="${id}" data-side="algorithm" data-feature="${id}" aria-label="${label}"><span>右</span><i></i></button>
  </div>`
}

function field(id, name, min, max, step, description = '') {
  return `<label class="field" id="row-${id}" title="${description}">
    <span>${name}</span><output for="${id}"></output>
    <input type="range" id="${id}" aria-label="${name}" min="${min}" max="${max}" step="${step}">
  </label>`
}
function menu(id, symbol, opts, extra = '') {
  return `<div id="${id}" class="menu">
    <button class="selector glass" aria-expanded="false" aria-controls="options-${id}">
      ${symbol ? icon(symbol) : ''}<span></span>${icon('caret', 15)}
    </button>
    <div class="options glass" id="options-${id}" hidden>
      ${Array.from(opts.entries(), ([i, name]) => `<button data-value="${i}">${name}${icon('check', 15)}</button>`).join('')}
      ${extra}
    </div>
  </div>`
}
const action = (id, label, symbol, text = '') =>
  `<button class="action glass" id="${id}" title="${label}" aria-label="${label}">${icon(symbol, 19)}${text}</button>`

export function createUI(state, reset, setView, resize, levelInfo) {
  const $ = (id) => document.getElementById(id)
  const cards = algorithms
    .slice(1)
    .map(
      ([name, label, help], index) => `
    <button class="algo" data-mode="${index + 1}" title="${help}" aria-label="${name} ${label}">
      <span class="example" aria-hidden="true"><i></i></span>
      <span><b>${name}</b><small>${label}</small></span>
    </button>`
    )
    .join('')

  $('ui').innerHTML = `
    <div class="shade"></div>
    <div class="brand">${logo}<h1>Shadow Lab</h1><span class="perf"><i></i><span id="fps">—</span> FPS</span></div>
    <nav>
      ${action('compare', '分屏对比 (C)', 'compare', '分屏对比')}
      ${action('fullscreen', '全屏 (F)', 'expand')}
      ${action('toggle', '收起或展开控制面板 (H)', 'panel')}
    </nav>
    <aside class="glass" id="inspector">
      <section>
        <h2>${icon('layers')}<span id="algorithmTitle">阴影算法</span><button id="reset" title="恢复所有默认参数和视角 (R)">${icon('reset', 15)}重置</button></h2>
        <div class="algos">${cards}</div>
        <div id="pcssOptions">
          ${feature('csm', 'CSM 三级级联', '只切换深度图。关闭时使用单张全场贴图，开启时增加近、中两级。')}
          ${feature('pcssPlus', '改进版 PCSS', '只切换 PCSS 过滤。关闭时使用原版，开启时使用锥形遮挡搜索和可调最小过滤半径。')}
        </div>
      </section>
      <section>
        <h2>${icon('sliders')}阴影参数<button id="contactAA" role="switch" aria-checked="true" title="仅影响原版 PCSS。开启后在窄半影处使用 3×3 加权过滤。">原版接触抗锯齿<i></i></button></h2>
        <div id="quality">贴图分辨率</div>
        <div id="sizes" role="group" aria-labelledby="quality">
          ${[512, 1024, 2048, 4096].map((n) => `<button data-size="${n}">${n}</button>`).join('')}
        </div>
        ${field('bias', '深度偏移', 0, 30, 0.5, '增大偏移可以减轻自阴影条纹，过大时阴影会与物体分离。')}
        ${field('normalBias', '投射端法线偏移 · Unity', 0, 2, 0.05, 'Unity Built-in Normal Bias。生成深度图时沿顶点法线向内偏移，按每级纹素尺寸和光照夹角的正弦缩放。过大会缩小阴影或漏光。')}
        ${field('receiverBias', '接收端法线偏移', 0, 30, 0.5, '原版偏移。只沿接收面的几何法线移动阴影查询点，不改变深度贴图。可设为 0 单独观察投射端偏移。')}
        ${field('pcfRadius', '过滤半径', 0.5, 12, 0.5, 'PCF 的固定采样半径，以阴影纹素为单位。')}
        ${field('radius', '光源角半径', 0.1, 5, 0.05, 'PCSS 使用的光源角半径。数值越大，远处投影越柔和。')}
        ${field('minRadius', '最小过滤半径', 0, 4, 0.25, '仅影响改进版 PCSS。按当前阴影贴图的纹素大小限制采样半径，数值过大会模糊接触阴影。')}
        ${field('blurRadius', '模糊半径', 1, 12, 1, 'VSM 的高斯过滤半径，以阴影纹素为单位。')}
        ${field('bleed', '漏光抑制', 0, 0.95, 0.01, '去掉低概率的亮部，减少 VSM 的漏光。')}
      </section>
      <section>
        <h2>${icon('sun')}太阳光<button id="rotate" role="switch" aria-checked="false" title="连续改变太阳方位角 (空格)">自动旋转<i></i></button></h2>
        ${field('azimuth', '方位角', 0, 360, 1)}
        ${field('elevation', '高度角', 8, 88, 1)}
      </section>
    </aside>
    <div class="bottom">
      ${menu('camera', 'camera', cameras, `<button id="corniceTest" title="重置到 1024、方位角 288°、高度角 42°，左侧原版，右侧仅开启 CSM。">檐口对照${icon('compare', 15)}</button>`)}
      ${menu('mode', 'eye', modes)}
      <div class="guide">${icon('left', 16)}旋转 ${icon('right', 16)}平移 ${icon('wheel', 16)}缩放</div>
    </div>
    <div class="levels glass" id="levels" hidden>
      ${['近', '中', '远']
        .map((name, i) => `<button data-level="${i}"><i></i>${name}<span></span></button>`)
        .join('')}
    </div>
    <div id="divider" hidden>
      ${menu('reference', null, choices)}
      ${menu('algorithm', null, choices)}
      <button id="handle" title="拖动分隔线，或用左右方向键微调" aria-label="调整分屏位置">${icon('drag', 21)}</button>
    </div>`

  const inspector = $('inspector')
  let panelOpen = innerWidth > 760,
    location = 0.5,
    selectedCamera = 0
  const visible = (test) => test(state.algorithm) || (state.compare && test(state.reference))
  const has = (i) => visible((mode) => mode === i)
  const featureButtons = document.querySelectorAll('#pcssOptions [role="switch"]')
  const slide = $('divider')
  function layout() {
    inspector.hidden = !panelOpen
    $('toggle').setAttribute('aria-expanded', panelOpen)
    const inset = panelOpen && innerWidth > 760 ? inspector.offsetWidth + 22 : 0
    const limit = Math.max(220, innerWidth - inset)
    state.split = Math.max(20, Math.min(limit - 20, limit * location))
    // Keep both menus reachable even when dragging the split to a screen edge.
    const margin = Math.min(178, limit / 2)
    const anchor = Math.max(margin, Math.min(limit - margin, state.split))
    slide.style.setProperty('--menu-offset', anchor - state.split + 'px')
    slide.style.left = state.split + 'px'
    resize(inset)
  }
  function showValue(row) {
    const { id, min, max } = row,
      value = state[id]
    const string =
      {
        radius: value.toFixed(2) + '°',
        bias: value.toFixed(1) + ' mm',
        normalBias: value.toFixed(2) + ' 纹素',
        receiverBias: value.toFixed(1) + ' mm',
        pcfRadius: value.toFixed(1) + ' px',
        minRadius: value.toFixed(2) + ' 纹素',
        blurRadius: value + ' px',
        bleed: Math.round(100 * value) + '%',
      }[id] || Math.round(value) + '°'
    row.value = value
    row.previousElementSibling.textContent = string
    row.style.setProperty('--progress', (100 * (value - min)) / (max - min) + '%')
  }
  function update() {
    if (!state.compare && state.algorithm === 0) {
      state.algorithm = state.reference
      state.reference = 0
    }
    document.querySelector('.shade').hidden = state.viewMode !== 0
    document.body.classList.toggle('debug-view', state.viewMode !== 0)
    $('algorithmTitle').textContent = state.compare ? '右侧算法' : '阴影算法'
    const card = isPCSS(state.algorithm) ? 3 : state.algorithm
    for (const b of document.querySelectorAll('.algo'))
      b.setAttribute('aria-pressed', +b.dataset.mode === card)
    for (const b of $('sizes').children)
      b.setAttribute('aria-pressed', +b.dataset.size === state.resolution)
    $('rotate').setAttribute('aria-checked', state.rotate)
    $('contactAA').setAttribute('aria-checked', state.contactAA)
    $('compare').setAttribute('aria-pressed', state.compare)
    slide.hidden = !state.compare
    $('pcssOptions').hidden = !visible(isPCSS)
    $('pcssOptions').classList.toggle('split', state.compare)
    for (const button of featureButtons) {
      const { side, feature } = button.dataset
      const mode = state[side]
      button.disabled = !isPCSS(mode)
      button.setAttribute('aria-checked', feature === 'csm' ? hasCSM(mode) : isImproved(mode))
      const prefix = state.compare ? (side === 'reference' ? '左侧' : '右侧') : ''
      button.setAttribute('aria-label', prefix + button.parentElement.firstElementChild.textContent)
    }
    $('contactAA').hidden = !visible((mode) => isPCSS(mode) && !isImproved(mode))
    $('row-radius').hidden = !visible(isPCSS)
    $('row-minRadius').hidden = !visible(isImproved)
    $('quality').textContent = visible(hasCSM) ? '每级贴图分辨率' : '贴图分辨率'
    $('levels').hidden = state.viewMode < 2 || !hasCSM(state.algorithm)
    for (const button of $('levels').children) {
      button.disabled = state.viewMode !== 2
      button.setAttribute(
        'aria-pressed',
        !button.disabled && +button.dataset.level === state.depthLevel
      )
    }
    $('row-pcfRadius').hidden = !has(2)
    $('row-blurRadius').hidden = $('row-bleed').hidden = !has(4)
    for (const row of document.querySelectorAll('input')) showValue(row)
    for (const id of ['camera', 'mode', 'reference', 'algorithm']) {
      const key = id === 'camera' ? selectedCamera : id === 'mode' ? state.viewMode : state[id]
      const opts = $(id).querySelectorAll('.options [data-value]')
      for (const b of opts) b.setAttribute('aria-pressed', key === +b.dataset.value)
      $(id).querySelector('.selector span').textContent =
        key === -1 ? '自由视角' : $(id).querySelector(`[data-value="${key}"]`).textContent
    }
    layout()
  }
  function pick(which, value, swap = false) {
    if (state.viewMode >= 2) state.viewMode = 0
    if (swap && state.compare) {
      const other = which === 'reference' ? 'algorithm' : 'reference'
      if (state[other] === value) state[other] = state[which]
    }
    state[which] = value
    update()
  }
  function closeMenus() {
    document.querySelectorAll('.options').forEach((el) => {
      el.hidden = true
      el.previousElementSibling.setAttribute('aria-expanded', 'false')
    })
  }
  for (const parent of document.querySelectorAll('.menu')) {
    const id = parent.id
    const [button, list] = parent.children
    button.onclick = () => {
      const show = list.hidden
      closeMenus()
      list.hidden = !show
      button.setAttribute('aria-expanded', show)
    }
    for (const choice of list.querySelectorAll('[data-value]')) {
      choice.onclick = () => {
        closeMenus()
        const n = +choice.dataset.value
        if (id === 'camera') {
          selectedCamera = n
          setView(n)
          if (state.viewMode === 2) state.viewMode = 0
        } else if (id === 'mode') {
          if (n >= 2) {
            // A depth map or cascade diagnostic is shown across the entire viewport.
            if (!hasCSM(state.algorithm) && visible(hasCSM)) {
              ;[state.algorithm, state.reference] = [state.reference, state.algorithm]
            } else if (n === 3 && !hasCSM(state.algorithm)) {
              state.reference = state.algorithm
              state.algorithm = pcssMode(true, !isPCSS(state.algorithm) || isImproved(state.algorithm))
            }
            state.compare = false
          }
          state.viewMode = n
        } else {
          pick(id, n, true)
          return
        }
        update()
      }
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.menu')) closeMenus()
  })
  $('corniceTest').onclick = () => {
    closeMenus()
    reset()
    selectedCamera = 4
    setView(selectedCamera)
    state.azimuth = 288
    state.resolution = 1024
    state.algorithm = pcssMode(true, false)
    $('compare').click()
  }
  for (const button of featureButtons) {
    button.onclick = () => {
      const { side, feature } = button.dataset
      const csm = hasCSM(state[side])
      const improved = isImproved(state[side])
      // Only change this side, even when both halves end up identical.
      state[side] = feature === 'csm' ? pcssMode(!csm, improved) : pcssMode(csm, !improved)
      if (state.viewMode === 3 && !hasCSM(state.algorithm)) state.viewMode = 0
      update()
    }
  }
  for (const b of $('levels').children)
    b.onclick = () => {
      state.depthLevel = +b.dataset.level
      update()
    }
  for (const b of document.querySelectorAll('.algo'))
    b.onclick = () => {
      const mode = +b.dataset.mode
      pick('algorithm', mode === 3 && isPCSS(state.algorithm) ? state.algorithm : mode)
    }
  for (const b of $('sizes').children)
    b.onclick = () => {
      state.resolution = +b.dataset.size
      update()
    }
  for (const row of document.querySelectorAll('input')) {
    row.oninput = () => {
      if (row.id === 'azimuth') {
        state.rotate = false
        $('rotate').setAttribute('aria-checked', 'false')
      }
      state[row.id] = +row.value
      showValue(row)
    }
  }
  $('compare').onclick = () => {
    state.compare = !state.compare
    if (state.viewMode >= 2) state.viewMode = 0
    if (state.compare && state.reference === state.algorithm)
      state.reference = state.algorithm === 3 ? 5 : 3
    if (innerWidth <= 760 && state.compare) panelOpen = false
    location = 0.5
    update()
  }
  $('toggle').onclick = () => {
    panelOpen = !panelOpen
    layout()
  }
  $('contactAA').onclick = () => {
    state.contactAA = !state.contactAA
    update()
  }
  $('rotate').onclick = () => {
    state.rotate = !state.rotate
    if (!state.rotate) state.azimuth = Math.round(state.azimuth)
    update()
  }
  $('fullscreen').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  if (!document.fullscreenEnabled) $('fullscreen').hidden = true
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand', 19)
  })
  $('reset').onclick = () => {
    selectedCamera = 0
    reset()
    update()
  }
  const drag = $('handle')
  drag.onpointerdown = (e) => drag.setPointerCapture(e.pointerId)
  drag.onpointermove = (e) => {
    if (!drag.hasPointerCapture(e.pointerId)) return
    const width = innerWidth - (panelOpen && innerWidth > 760 ? inspector.offsetWidth + 22 : 0)
    location = Math.min(1, Math.max(0, e.clientX / width))
    layout()
  }
  drag.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    location = Math.max(0, Math.min(1, location + (e.key === 'ArrowLeft' ? -0.02 : 0.02)))
    layout()
  }
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
    if (e.key === 'Escape') closeMenus()
    if (e.key === ' ' && e.target.tagName === 'BUTTON') return
    const name = { h: 'toggle', c: 'compare', f: 'fullscreen', r: 'reset', ' ': 'rotate' }[
      e.key.toLowerCase()
    ]
    if (name) {
      e.preventDefault()
      $(name).click()
    }
    if (/^[1-7]$/.test(e.key) && !$('algorithm').querySelector(`[data-value="${e.key}"]`).disabled)
      pick('algorithm', +e.key)
  })
  window.addEventListener('resize', layout)
  update()
  return {
    diagnostics: () => {
      if ($('levels').hidden) return
      const { widths, splits } = levelInfo()
      for (const button of $('levels').children) {
        const i = +button.dataset.level
        const text =
          state.viewMode === 2
            ? ((widths[i] * 1000) / state.resolution).toFixed(1) + ' mm'
            : (i === 0 ? '0' : splits[i - 1]) + (i === 2 ? ' m 以外' : '–' + splits[i] + ' m')
        if (button.lastElementChild.textContent === text) continue
        button.lastElementChild.textContent = text
        button.title =
          state.viewMode === 2
            ? '点击查看该级深度。数值为每个纹素在光源投影平面覆盖的宽度。'
            : '按相机视深划分，过渡区域在相邻两级之间平滑混合。'
      }
    },
    tick: () => showValue($('azimuth')),
    move: () => {
      if (selectedCamera !== -1) {
        selectedCamera = -1
        $('camera').querySelector('.selector span').textContent = '自由视角'
        $('camera')
          .querySelectorAll('.options button')
          .forEach((b) => b.setAttribute('aria-pressed', false))
      }
    },
    fps: (n) => ($('fps').textContent = n),
  }
}
