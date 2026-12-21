import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
const url = pathToFileURL('A Hole in the Sun - Eye Cut.html').href
const dir = 'output/playwright/'
await mkdir(dir, { recursive: true })
await mkdir('proof', { recursive: true })
const errors = []
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
async function open(width, height, opts = {}, manual = false) {
  const page = await b.newPage({ viewport: { width, height }, ...opts })
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 1400))
      errors.push(m.text().slice(0, 160))
    }
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push('Remote request in offline mode')
  })
  await page.goto(url + (manual ? '?manual' : ''))
  await page.waitForFunction(() => !!window.inspectSun)
  await page.waitForTimeout(240)
  return page
}
const get = (p) => p.evaluate(() => window.inspectSun())
const snap = (p, name) => p.screenshot({ path: dir + name + '.jpg', quality: 94 })
// Test the actual button and slider hit areas, including the transient guide.
// Check the longest labels while the controls are still on screen.
async function controlsFit(page, study) {
  const issues = await page.evaluate((following) => {
    const bounds = []
    const failures = []
    const widgets = document.querySelectorAll('#ui .title, #ui button, #ui label, #guide')
    for (const el of widgets) {
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (!box.width || !box.height || style.visibility === 'hidden') continue
      const id = el.id || el.querySelector('input')?.id || el.className
      if (
        box.left < -0.5 ||
        box.top < -0.5 ||
        box.right > innerWidth + 0.5 ||
        box.bottom > innerHeight + 0.5
      ) {
        failures.push(id + ' outside viewport')
      }
      for (const other of bounds) {
        const dx = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left)
        const dy = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top)
        if (dx > 0.5 && dy > 0.5)
          failures.push(id + ' overlaps ' + other.id + ' by ' + dx.toFixed(1) + '×' + dy.toFixed(1))
      }
      bounds.push({ id, box })
    }
    for (const control of [
      'day',
      'weather',
      'study',
      following ? 'freeze' : 'side',
      'guide',
      'mode',
      'reel',
      'sound',
      'reset',
    ]) {
      if (!bounds.some(({ id }) => id === control)) failures.push(control + ' missing')
    }
    if (bounds.some(({ id }) => id === (following ? 'side' : 'freeze')))
      failures.push('unexpected view control')
    return failures.map(
      (issue) =>
        innerWidth + '×' + innerHeight + ' ' + (following ? 'starling' : 'basin') + ' ' + issue,
    )
  }, study)
  if (issues.length) {
    await snap(page, 'layout-' + page.viewportSize().width + '-' + (study ? 'starling' : 'basin'))
    errors.push(...issues)
    console.error(issues)
  }
}
async function checkStudy(page) {
  const key = (k) => page.keyboard.press(k)
  await page.click('#reset')
  await page.waitForTimeout(550)
  await controlsFit(page, false)
  const basin = await get(page)
  await key('s')
  await page.waitForFunction(
    () => window.inspectSun().following && window.inspectSun().phase > 1.89,
  )
  await controlsFit(page, true)
  assert.match(await page.locator('#guide').textContent(), /orbit.*scroll/i)
  assert.equal(await page.locator('#study').getAttribute('aria-pressed'), 'true')
  await snap(page, 'starling-desktop')
  await key('Space')
  const paused = await get(page)
  assert(paused.resting && paused.following && paused.open === 0)
  assert.equal(await page.locator('#freeze').getAttribute('aria-pressed'), 'true')
  await page.mouse.dblclick(720, 445)
  await page.waitForFunction(() => window.inspectSun().lens.zoom > 4)
  assert.equal((await get(page)).phase, paused.phase)
  await snap(page, 'starling-focus')
  await page.mouse.dblclick(720, 445)
  await page.waitForFunction(() => window.inspectSun().lens.zoom < 1.04)
  await page.mouse.move(720, 445)
  await page.mouse.down()
  await page.mouse.move(615, 522, { steps: 8 })
  await page.mouse.up()
  await page.mouse.wheel(0, -152)
  await page.waitForFunction(() => window.inspectSun().lens.zoom > 1.27)
  const moved = await get(page)
  assert(moved.lens.yaw > paused.lens.yaw + 0.24 && moved.lens.tilt > paused.lens.tilt + 0.17)
  assert.equal(moved.phase, paused.phase)
  assert.equal(moved.open, 0)
  await snap(page, 'starling-orbit')
  await key('b')
  await page.waitForFunction(() => window.inspectSun().mode === 1)
  await snap(page, 'starling-clay')
  await key('b')
  await page.waitForFunction(() => window.inspectSun().mode === 2)
  await snap(page, 'starling-wire')
  assert.equal((await get(page)).phase, paused.phase)
  await key('b')
  await page.click('#freeze')
  await page.waitForFunction((before) => window.inspectSun().phase > before + 0.15, paused.phase)
  assert(!(await get(page)).resting)
  await page.click('#freeze')
  const stopped = await get(page)
  await page.waitForTimeout(180)
  assert(stopped.resting && (await get(page)).phase === stopped.phase)
  await key('Space')
  await page.waitForFunction((before) => window.inspectSun().phase > before + 0.13, stopped.phase)
  await key('Escape')
  await page.waitForFunction(
    () => !window.inspectSun().following && window.inspectSun().position[2] > 40,
  )
  const restored = await get(page)
  assert(!restored.resting && restored.mode === 0 && restored.open === 0)
  assert(Math.abs(restored.zoom - basin.zoom) < 0.01 && Math.abs(restored.yaw - basin.yaw) < 0.01)
  assert.equal(await page.locator('#study').getAttribute('aria-pressed'), 'false')
  assert.match(await page.locator('#guide').textContent(), /drag to part.*click to dive/i)
  console.log(
    'PASS starling keyboard, wingbeat pause/resume, double-click focus, drag, wheel, modes and Escape',
  )
}
async function checkTouchStudy(page, touch) {
  await page.tap('#reset')
  await page.tap('#study')
  await page.waitForFunction(
    () => window.inspectSun().following && window.inspectSun().phase > 1.89,
  )
  await controlsFit(page, true)
  assert.match(await page.locator('#guide').textContent(), /orbit.*pinch/i)
  await snap(page, 'starling-mobile')
  await page.tap('#freeze')
  const paused = await get(page)
  assert(paused.resting)
  await touch('touchStart', [205, 430])
  await touch('touchMove', [180, 460])
  await touch('touchMove', [164, 495])
  await touch('touchEnd')
  await page.waitForTimeout(440)
  const rotated = await get(page)
  assert(rotated.lens.yaw > paused.lens.yaw + 0.4 && rotated.lens.tilt > paused.lens.tilt + 0.16)
  await touch('touchStart', [158, 421], [232, 421])
  await touch('touchMove', [111, 421], [279, 421])
  await touch('touchEnd')
  await page.waitForFunction(() => window.inspectSun().lens.zoom > 2.12)
  const pinch = await get(page)
  assert(
    Math.abs(rotated.lens.yaw - pinch.lens.yaw) < 0.02 &&
      Math.abs(rotated.lens.tilt - pinch.lens.tilt) < 0.02,
  )
  assert(pinch.open === 0 && pinch.phase === paused.phase && pinch.resting)
  await snap(page, 'starling-mobile-pinch')
  await page.tap('#freeze')
  await page.waitForFunction((before) => window.inspectSun().phase > before + 0.15, paused.phase)
  await page.tap('#study')
  assert(!(await get(page)).following)
  // Wireframe and Resume exercise the widest control labels on narrow phones,
  // landscape and the tablet/desktop media-query boundaries.
  await page.tap('#mode')
  await page.tap('#mode')
  await page.waitForFunction(() => window.inspectSun().mode === 2)
  const sizes = [
    [390, 844],
    [320, 568],
    [375, 812],
    [491, 700],
    [568, 320],
    [768, 1024],
    [836, 680],
    [1031, 700],
    [1211, 785],
    [1301, 820],
    [1441, 900],
  ]
  for (const following of [false, true]) {
    if (following) {
      await page.tap('#study')
      await page.tap('#freeze')
    }
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(([x, y]) => innerWidth === x && innerHeight === y, [width, height])
      await controlsFit(page, following)
    }
  }
  console.log('PASS starling touch orbit, pinch, flight pause and return')
}
try {
  if (process.argv.includes('--perf')) {
    const page = await open(1440, 900)
    await page.click('#reset')
    await page.waitForTimeout(650)
    const timing = await page.evaluate(async () => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      async function capture(movie) {
        const ts = []
        do {
          ts.push(await new Promise(requestAnimationFrame))
        } while (movie ? window.inspectSun().movie !== null : ts.length < 181)
        const times = ts.slice(1).map((t, i) => t - ts[i]),
          outliers = times.flatMap((d, i) =>
            d > 19 ? [[Math.round(ts[i] - ts[0]), Math.round(d)]] : [],
          )
        const sorted = times.slice().sort((a, b) => a - b)
        return {
          frames: ts.length,
          fps: (1000 * times.length) / (ts.at(-1) - ts[0]),
          p95: sorted[Math.floor(sorted.length * 0.95)],
          max: sorted.at(-1),
          slow: outliers.length,
          estimatedDrops60Hz: times.reduce(
            (s, t) => s + Math.max(0, Math.round(t / (1000 / 60)) - 1),
            0,
          ),
          outliers,
        }
      }
      window.clockFrames = capture
      const idle = await capture(false)
      document.getElementById('reel').click()
      const reel = await capture(true)
      document.getElementById('study').click()
      await new Promise((r) => setTimeout(r, 360))
      const starling = await capture(false)
      return {
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        idle,
        reel,
        starling,
      }
    })
    await page.click('#reset')
    await page.waitForTimeout(310)
    await page.mouse.move(565, 495)
    await page.mouse.down()
    await page.mouse.move(910, 310, { steps: 17 })
    assert((await get(page)).pressed > 0.1)
    timing.heldStroke = await page.evaluate(() => window.clockFrames(false))
    await page.mouse.up()
    timing.cpu = cpus()[0].model
    timing.chrome = b.version()
    console.log(timing)
    await writeFile('proof/timing.json', JSON.stringify(timing, null, 2))
  } else if (process.argv.includes('--controls')) {
    const p = await open(1440, 900)
    const wait = (ms) => p.waitForTimeout(ms)
    const key = (k) => p.keyboard.press(k)
    await p.click('#reset')
    await wait(150)
    assert.equal((await get(p)).open, 0)
    await p.mouse.move(650, 398)
    await p.mouse.move(748, 374, { steps: 6 })
    await wait(112)
    const brush = await get(p)
    assert(brush.hover > 0.11 && brush.pressed === 0 && !brush.sound)
    await wait(890)
    assert.equal((await get(p)).hover, 0)
    await p.mouse.move(496, 475)
    await p.mouse.down()
    await p.mouse.move(930, 337, { steps: 14 })
    await wait(840)
    let state = await get(p)
    assert(state.open > 0.8 && state.sound)
    await snap(p, 'gesture')
    await p.mouse.up()
    await wait(2600)
    assert((await get(p)).open < 0.03)
    await key('m')
    assert(!(await get(p)).sound)
    await key('b')
    await wait(180)
    assert((await get(p)).mode === 1)
    await snap(p, 'clay')
    await p.click('#mode')
    await wait(220)
    assert((await get(p)).mode === 2)
    await snap(p, 'wire')
    await key('b')
    await p.keyboard.down('c')
    await wait(1000)
    assert((await get(p)).side > 0.88)
    await snap(p, 'side')
    await p.keyboard.up('c')
    await wait(1000)
    assert((await get(p)).side < 0.1)
    await p.mouse.move(430, 400)
    await p.mouse.down({ button: 'right' })
    await p.mouse.move(660, 525, { steps: 9 })
    await p.mouse.up({ button: 'right' })
    await p.mouse.wheel(0, -140)
    await wait(630)
    const changed = await get(p)
    assert(changed.yaw < -0.19 && changed.zoom > 1.1 && changed.pitch > 0.1)
    await p.locator('#day').press('Home')
    await p.locator('#weather').press('End')
    await wait(880)
    state = await get(p)
    assert(state.mist > 0.98 && state.sunset < 0.02)
    await snap(p, 'silver')
    await key('r')
    await wait(750)
    assert((await get(p)).movie > 0.5)
    await key('Escape')
    await wait(300)
    const restored = await get(p)
    assert(
      restored.movie === null &&
        Math.abs(state.yaw - restored.yaw) < 0.005 &&
        restored.mist > 0.98 &&
        !restored.sound,
    )
    await p.click('#reset')
    await wait(700)
    await key('h')
    await wait(420)
    await snap(p, 'full-bleed')
    await key('h')
    await p.focus('#world')
    await key('Space')
    await wait(710)
    assert((await get(p)).open > 0.7)
    await checkStudy(p)
    await p.close()
    const q = await open(390, 844, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const cdp = await q.context().newCDPSession(q)
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      })
    await q.tap('#reset')
    await touch('touchStart', [169, 404], [216, 407])
    await touch('touchMove', [140, 402], [252, 414])
    await touch('touchEnd')
    await q.waitForTimeout(350)
    let pinch = await get(q)
    assert(pinch.open === 0 && pinch.zoom > 1.1 && pinch.flight > 3)
    await q.tap('#reset')
    await q.waitForTimeout(730)
    await touch('touchStart', [109, 435])
    await touch('touchMove', [195, 406])
    await touch('touchMove', [261, 379])
    await q.waitForTimeout(700)
    assert((await get(q)).open > 0.77)
    await snap(q, 'touch')
    await touch('touchEnd')
    await q.tap('#reel')
    await q.waitForTimeout(380)
    await q.tap('#world')
    await q.waitForTimeout(240)
    assert.equal((await get(q)).movie, null)
    await checkTouchStudy(q, touch)
    console.log(
      'PASS pointer trace, healing, mute, inspection, camera, sliders, reel restore, pinch and swipe',
    )
  } else {
    const p = await open(1920, 1080, {}, true)
    async function shot(t, name) {
      const data = await p.evaluate((t) => window.shot(t, 'image/png'), t)
      const bytes = Buffer.from(data.split(',')[1], 'base64')
      if (name) await writeFile('proof/' + name + '.png', bytes)
      return createHash('sha256').update(bytes).digest('hex')
    }
    const first = await shot(0, 'Totality')
    await shot(1.2, 'Cursor')
    await shot(1.87, 'Opening')
    await shot(2.86, 'Observer')
    await shot(3.75, 'Dive')
    await shot(260 / 60, 'Sun')
    await shot(261 / 60, 'Iris')
    await shot(5.5, 'Reveal')
    await shot(6.8, 'Starling')
    await shot(7.4, 'Wing study')
    await shot(8.09, 'Clay')
    await shot(8.8, 'Silver')
    const last = await shot(15)
    console.log({ first, last })
    assert.equal(first, last)
    await writeFile(
      'proof/loop.json',
      JSON.stringify(
        { first, last, resolution: [1920, 1080], format: 'PNG SHA-256', seconds: [0, 15] },
        null,
        2,
      ),
    )
    await p.close()
    const desktop = await open(1440, 900)
    await desktop.waitForTimeout(1240)
    await snap(desktop, 'desktop')
    await desktop.close()
    const phone = await open(390, 844, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await phone.waitForTimeout(1190)
    await snap(phone, 'mobile')
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
