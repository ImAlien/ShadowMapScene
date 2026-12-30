import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

// A local browser tests the shipped, offline artifact with no network access.
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: ['--enable-gpu', '--enable-unsafe-swiftshader'],
})
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, offline: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('WebGL: INVALID')) errors.push(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(pathToFileURL('dist/ShadowLab.html').href)
  await page.locator('#loading').waitFor({ state: 'detached', timeout: 20000 })
  const click = (selector) => page.locator(selector).click({ timeout: 5000 })
  async function choose(id, n) {
    await click('#' + id + ' .selector')
    await click('#' + id + ' [data-value="' + n + '"]')
  }
  async function setSlider(id, value) {
    await page.locator('#' + id).evaluate((el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input'))
    }, value)
  }
  // Sample the actual rendered framebuffer in the same frame as the draw.
  // Hashes are only compared within one test run, never across different GPUs.
  async function read(x = 475, measureEdge = false) {
    return page.evaluate(
      ([divider, measure]) =>
        new Promise((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const gl = document.querySelector('canvas').getContext('webgl2')
              const w = gl.drawingBufferWidth,
                h = gl.drawingBufferHeight
              const pixels = new Uint8Array(w * h * 4)
              gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
              let left = 0,
                right = 0,
                bright = 0,
                mid = 0
              for (let y = 0; y < h; y += 2)
                for (let x = 0; x < w; x += 2) {
                  const value = pixels[(y * w + x) * 4]
                  if (value > 200) bright++
                  if (value > 10 && value < 245) mid++
                  if (x < divider - 2) left = (Math.imul(left, 31) + value) | 0
                  if (x > divider + 2) right = (Math.imul(right, 31) + value) | 0
                }
              // At the cornice preset the 50% visibility boundary under the
              // straight beam should project to a straight screen-space line.
              // Fit the slope too, so a simple bias shift cannot improve RMS.
              let edgeRMS, edgeY
              if (measure) {
                const points = []
                const sample = (x, y) => pixels[((h - y - 1) * w + x) * 4]
                for (let x = 260; x < 760; x++) {
                  const center = Math.round(328 - 0.135 * x)
                  for (let y = center - 12; y < center + 12; y++) {
                    const a = sample(x, y),
                      b = sample(x, y + 1)
                    if (a < 128 && b >= 128) {
                      points.push([x, y + (127.5 - a) / (b - a)])
                      break
                    }
                  }
                }
                const mean = (fn) => points.reduce((sum, p) => sum + fn(...p), 0) / points.length
                const cx = mean((x) => x),
                  cy = mean((x, y) => y)
                const m = mean((x, y) => (x - cx) * (y - cy)) / mean((x) => (x - cx) ** 2)
                if (points.length > 480) {
                  edgeY = cy
                  edgeRMS = Math.sqrt(mean((x, y) => (y - cy - m * (x - cx)) ** 2))
                }
              }
              resolve({ left, right, bright, mid, edgeRMS, edgeY, glError: gl.getError() })
            })
          )
        }),
      [x, measureEdge]
    )
  }
  await page.waitForFunction(() => document.querySelector('#fps').textContent !== '—')
  // Take the reference from a stable pair of frames after startup. Keep
  // subsequent reset and split comparisons exact, without a pixel tolerance.
  let scene = await read()
  for (let i = 0; i < 5; i++) {
    const next = await read()
    if (next.left === scene.left && next.right === scene.right) break
    assert.ok(i < 4, 'static scene did not stabilize')
    scene = next
  }
  assert.ok(scene.mid > 50000)
  await choose('mode', 1)
  const hashes = []
  for (let i = 1; i <= 7; i++) {
    await page.keyboard.press(String(i))
    const image = await read()
    assert.equal(image.glError, 0)
    assert.ok(image.bright > 20000)
    hashes.push(image)
  }
  assert.equal(new Set(hashes.map((x) => x.left)).size, 7)
  assert.ok(hashes[2].mid > hashes[0].mid, 'PCSS should have more penumbra samples than hard shadows')
  // Default comparison is original PCSS vs. cascaded PCSS. Each side must
  // reproduce its standalone result, even when only one setting changes.
  await page.keyboard.press('5')
  await click('#compare')
  const pair = await read()
  assert.equal(pair.left, hashes[2].left)
  assert.equal(pair.right, hashes[4].right)
  // Toggle one factor on one side, including the identical-halves case.
  async function checkPair(left, right) {
    const split = await read()
    assert.equal(split.glError, 0)
    assert.equal(split.left, hashes[left - 1].left, 'left must match standalone mode ' + left)
    assert.equal(split.right, hashes[right - 1].right, 'right must match standalone mode ' + right)
  }
  await click('#pcssPlus')
  await checkPair(3, 7)
  assert.equal(await page.locator('#minRadius').isVisible(), false)
  await click('#csm')
  await checkPair(3, 3)
  await click('#pcssPlus')
  await checkPair(3, 6)
  await click('#left-csm')
  await checkPair(7, 6)
  await click('#contactAA')
  const rawCSM = await read()
  assert.notEqual(rawCSM.left, hashes[6].left)
  assert.equal(rawCSM.right, hashes[5].right)
  await click('#contactAA')
  await page.locator('#minRadius').press('ArrowRight')
  const widerSingle = await read()
  assert.equal(widerSingle.left, hashes[6].left)
  assert.notEqual(widerSingle.right, hashes[5].right)
  await page.locator('#minRadius').press('ArrowLeft')
  await click('#left-pcssPlus')
  await checkPair(5, 6)
  assert.equal(await page.locator('#contactAA').isVisible(), false)
  await click('#left-csm')
  await checkPair(6, 6)
  await click('#left-pcssPlus')
  await click('#csm')
  await checkPair(3, 5)
  await page.locator('#minRadius').press('Home')
  const narrower = await read()
  assert.equal(narrower.left, pair.left)
  assert.notEqual(narrower.right, pair.right)
  await click('#contactAA')
  const noLegacyAA = await read()
  assert.notEqual(noLegacyAA.left, narrower.left)
  assert.equal(noLegacyAA.right, narrower.right)
  await click('#contactAA')
  await choose('reference', 1)
  await page.keyboard.press('3')
  assert.ok(await page.locator('#left-csm').isDisabled())
  const split = await read()
  assert.equal(split.left, hashes[0].left)
  assert.equal(split.right, hashes[2].right)
  await click('#contactAA')
  const rawContact = await read()
  assert.equal(rawContact.left, split.left, 'PCSS contact filter must leave Hard unchanged')
  assert.notEqual(rawContact.right, split.right)
  await click('#contactAA')
  await page.locator('#normalBias').press('End')
  assert.notEqual((await read()).right, split.right)
  await page.locator('#normalBias').press('Home')
  assert.deepEqual(await read(), split)
  await page.locator('#receiverBias').press('End')
  assert.notEqual((await read()).right, split.right)
  await page.locator('#receiverBias').press('Home')
  assert.deepEqual(await read(), split)
  const handle = await page.locator('#handle').boundingBox()
  await page.mouse.move(handle.x + 19, handle.y + 19)
  await page.mouse.down()
  await page.mouse.move(733, 402, { steps: 5 })
  await page.mouse.up()
  assert.ok(Math.abs((await page.locator('#handle').boundingBox()).x + 19 - 733) < 2)
  await choose('reference', 2)
  await choose('algorithm', 4)
  await click('[data-size="512"]')
  const low = await read(733)
  assert.notEqual(low.right, split.right)
  await setSlider('normalBias', 0.4)
  assert.notEqual((await read(733)).right, low.right, 'caster offset invalidates VSM moments')
  await setSlider('normalBias', 0)
  assert.deepEqual(await read(733), low)
  await click('[data-size="4096"]')
  const high = await read(733)
  assert.equal(high.glError, 0)
  assert.notEqual(high.right, low.right)
  await click('[data-size="1024"]')
  await choose('mode', 2)
  const depth = await read()
  assert.ok(depth.mid > 15000)
  await click('#rotate')
  await page.waitForFunction(() => Number(document.getElementById('azimuth').value) !== 300)
  assert.notEqual((await read()).left, depth.left)
  await click('#rotate')
  await choose('mode', 0)
  const views = new Set()
  for (let i = 0; i < 5; i++) {
    await choose('camera', i)
    views.add((await read()).left)
  }
  assert.equal(views.size, 5)
  await click('[data-mode="3"]')
  await click('[data-size="512"]')
  const cornice = await read()
  await click('#contactAA')
  assert.notEqual((await read()).left, cornice.left)
  await click('#contactAA')
  await click('[data-size="1024"]')
  await setSlider('azimuth', 288)
  await choose('mode', 1)
  const original = await read(475, true)
  await click('#csm')
  const csmOnly = await read(475, true)
  await click('#csm')
  await click('#pcssPlus')
  await setSlider('minRadius', 2)
  const filterOnly = await read(475, true)
  await click('#csm')
  const improved = await read(475, true)
  const edges = [original, csmOnly, filterOnly, improved].map((x) => x.edgeRMS)
  assert.ok(edges.every(Number.isFinite), 'cornice edge must be measurable in all four modes')
  console.log('Cornice 50% edge RMS (px) — original / CSM only / filter only / both')
  console.log(1024, ...edges)
  assert.ok(improved.edgeRMS < original.edgeRMS * 0.8, 'expected smoother, detectable cornice edge')
  await setSlider('normalBias', 0.4)
  const inset = await read(475, true)
  assert.ok(inset.edgeY < improved.edgeY, 'insetting the caster should shorten the overhang shadow')
  console.log(
    'Caster inset 0.4 texels, RMS and signed boundary shift (px)',
    inset.edgeRMS,
    inset.edgeY - improved.edgeY
  )
  await setSlider('normalBias', 0)
  assert.deepEqual(await read(475, true), improved)
  for (const size of [512, 2048, 4096]) {
    await click(`[data-size="${size}"]`)
    const row = []
    for (const variant of ['3', '7', '6', '5']) {
      await page.keyboard.press(variant)
      const image = await read(475, true)
      assert.equal(image.glError, 0)
      row.push(image.edgeRMS)
    }
    console.log(size, ...row)
  }
  await click('[data-size="2048"]')
  await setSlider('minRadius', 2.5)
  const filtered = await read(475, true)
  console.log('CSM + improved PCSS, 2048, min radius 2.5, edge RMS (px)', filtered.edgeRMS)
  assert.ok(filtered.edgeRMS < improved.edgeRMS)
  await setSlider('minRadius', 2)
  await click('[data-size="1024"]')
  await choose('mode', 3)
  assert.ok(await page.locator('#levels').isVisible())
  assert.notEqual((await read()).left, improved.left)
  await choose('mode', 2)
  const maps = []
  for (let i = 0; i < 3; i++) {
    await click('[data-level="' + i + '"]')
    maps.push((await read()).left)
  }
  assert.equal(new Set(maps).size, 3)
  // A receiver offset changes only lookups. An inset must change the actual
  // caster depth in each map, even when no camera or light has moved.
  for (let i = 0; i < 3; i++) {
    await click('[data-level="' + i + '"]')
    await setSlider('receiverBias', 8)
    assert.equal((await read()).left, maps[i])
    await setSlider('receiverBias', 0)
    await setSlider('normalBias', 0.4)
    assert.notEqual((await read()).left, maps[i])
    await setSlider('normalBias', 0)
    assert.equal((await read()).left, maps[i])
  }
  await choose('camera', 1)
  await choose('mode', 2)
  assert.equal((await read()).left, maps[2], 'far map stays fixed when camera changes')
  await click('[data-level="0"]')
  assert.notEqual((await read()).left, maps[0], 'near map follows camera')
  await choose('mode', 1)
  await click('[data-size="4096"]')
  assert.equal((await read()).glError, 0)
  await page.keyboard.press('r')
  await click('#camera .selector')
  await click('#corniceTest')
  await choose('mode', 1)
  const testPreset = await read()
  assert.equal(testPreset.left, original.left)
  assert.equal(testPreset.right, csmOnly.right)
  await choose('mode', 3)
  assert.equal(await page.locator('#pcssPlus').getAttribute('aria-checked'), 'false')
  await click('#csm')
  assert.equal(await page.locator('#levels').isVisible(), false)
  await choose('mode', 1)
  assert.equal((await read()).left, original.left)
  await page.keyboard.press('r')
  assert.equal(await page.locator('#contactAA').getAttribute('aria-checked'), 'true')
  assert.equal(await page.locator('#normalBias').inputValue(), '0')
  assert.equal(await page.locator('#receiverBias').inputValue(), '0')
  assert.deepEqual(await read(), scene)
  // Swapping the two algorithms must not hide cascade diagnostics.
  await page.keyboard.press('c')
  await choose('reference', 0)
  const unshadowed = await read()
  await setSlider('normalBias', 1)
  const biased = await read()
  assert.equal(biased.left, unshadowed.left, 'caster bias must not move main camera geometry')
  assert.notEqual(biased.right, unshadowed.right)
  await setSlider('normalBias', 0)
  await choose('reference', 3)
  await choose('reference', 5)
  const swapped = await read()
  assert.equal(swapped.left, scene.left)
  await choose('mode', 2)
  assert.ok(await page.locator('#levels').isVisible())
  await page.keyboard.press('c')
  assert.equal((await read()).right, scene.right)
  assert.notEqual(swapped.right, scene.right)
  await page.keyboard.press('r')
  await page.keyboard.press('h')
  assert.equal(await page.locator('#inspector').isVisible(), false)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press('c')
  assert.ok((await read(195)).mid > 15000)
  await page.mouse.move(195, 422)
  await page.mouse.down()
  await page.mouse.move(42, 422, { steps: 4 })
  await page.mouse.up()
  assert.ok((await page.locator('#handle').boundingBox()).x < 30)
  assert.ok((await page.locator('#reference .selector').boundingBox()).x > 0)
  await choose('algorithm', 7)
  await choose('reference', 6)
  assert.equal(await page.locator('#left-csm').getAttribute('aria-checked'), 'false')
  assert.equal(await page.locator('#csm').getAttribute('aria-checked'), 'true')
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline launch, four PCSS combinations, independent switches, exact split, drag, 512–4096, cascade maps, sun, cameras, reset, mobile'
  )
} finally {
  await browser.close()
}
