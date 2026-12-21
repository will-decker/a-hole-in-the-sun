import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { V, clamp, smooth, mix, uni, plumageLayer } from './common.js'
import { landscape } from './sky.js'
import { basin } from './basin.js'
import { flock } from './flock.js'
import { figures } from './figures.js'
import { score, slash, frame, origin, portrait, joinFlight, diveStart } from './camera.js'
import { irisCut } from './gesture.js'
import { Sound, track } from './sound.js'
import './style.css'

const $ = (id) => document.getElementById(id),
  canvas = $('world'),
  body = document.body
const manual = new URLSearchParams(location.search).has('manual')
const sound = new Sound(),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(41.8, 1, 0.052, 355)
let renderer,
  tide,
  birds,
  pose,
  now = 0,
  elapsed = 0,
  last,
  movie = null,
  run = 0,
  entry = null,
  pan = 0,
  fly = 50,
  auto = true,
  interrupted = -10,
  priorSlash = null,
  muted = false
const defaults = { mode: 0, yaw: 0, pitch: 0, zoom: 1, side: 0, mist: 0.09, sunset: 1 }
let s = { ...defaults },
  goal = { ...defaults },
  sideKey = false,
  hide = false
const ray = new T.Raycaster(),
  point = new V(),
  plane = new T.Plane(new V(0, 0, 1), 12)
const fingers = new Map()
const featherDefaults = { yaw: 0.53, tilt: -0.11, zoom: 1 }
let following = false,
  resting = false,
  phase = 1.66
let lens = { ...featherDefaults },
  orbit = { ...featherDefaults }
const aviary = new V(-7.91, 16.2, 7.45)
const basinCue = matchMedia('(hover:hover) and (pointer:fine)').matches
  ? 'Drag to part the flock · Click to dive'
  : 'Drag to part the flock · Tap to dive'
let detailed = false, requested = null, loadingDetail = null
function cancelRequest() {
  if (!body.classList.contains('waiting')) return
  requested = null
  $('guide').textContent = basinCue
  body.classList.remove('waiting')
}
// Remember an early tap while keeping the flock interactive on slow networks.
function waitForBird(action) {
  if (detailed) return false
  requested = action
  $('guide').textContent = 'Loading starling…'
  body.classList.add('waiting')
  loadDetail()
  return true
}
function enterStudy(on = !following) {
  if (on && waitForBird(enterStudy)) return
  following = on
  resting = false
  phase = 1.66
  orbit = { ...featherDefaults }
  lens = { ...orbit }
  body.classList.toggle('following', following)
  body.classList.remove('used')
  pending = null
  fingers.clear()
  birds.release()
  $('guide').textContent = on ? 'Drag to orbit · Scroll to zoom' : basinCue
  if (on && matchMedia('(pointer:coarse)').matches)
    $('guide').textContent = 'Drag to orbit · Pinch to zoom'
  update()
}
function toggleBeat() {
  resting = !resting
  update()
}
function portraitView(dt) {
  for (const k in orbit) lens[k] = mix(lens[k], orbit[k], 1 - Math.exp(-dt * 12))
  if (!resting) phase += dt * 1.94
  const zoomed = smooth(1.12, 3.61, lens.zoom)
  const tilt = lens.tilt
  const subject = aviary.clone()
  const cam = portrait(subject, lens.yaw, tilt, zoomed, 41.2 / lens.zoom, 0.012, 2.39)
  const correction = (0.115 * Math.sin(phase) - 0.056) * (1 - zoomed)
  cam[1] += correction
  cam[4] += correction
  return {
    ...s,
    cam,
    study: subject,
    phase,
    bank: 0.21 + 0.165 * Math.cos(phase * 0.64),
    heading: -0.095 + 0.11 * Math.cos(phase * 0.73),
    lift: 0.106 + 0.064 * Math.sin(phase + 0.26),
    movie: null,
    clock: now,
    split: 0,
    front: 13,
    flight: 45,
  }
}
function changeZoom(delta) {
  if (following) {
    orbit.zoom = clamp(orbit.zoom * delta, 0.67, 6.3)
    body.classList.add('used')
  } else goal.zoom = clamp(goal.zoom * delta, 0.71, 1.9)
}
let pending
function startTouch() {
  if (!pending) return
  const e = pending
  pending = null
  if (fingers.size === 1) mark(e, true)
}
function size() {
  const w = innerWidth,
    h = innerHeight,
    scale = manual ? 1 : Math.min(devicePixelRatio, 1.6, Math.sqrt(2300000 / (w * h)))
  renderer.setPixelRatio(scale)
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  tide.resize(w * scale, h * scale)
}
let wasInteractive = true
function display(state, dt, offline = false) {
  frame(camera, state)
  if (offline && wasInteractive) birds.reset()
  wasInteractive = !offline
  state.eye = camera.position
  birds.advance(dt, state.liveFlock ? { ...state, movie: null } : state)
  const open = clamp(Math.max(state.split, birds.energy))
  if (!manual) sound.update(dt, open, pan, state.mist, state.movie)
  uni.clock.value = state.clock
  uni.mode.value = state.mode
  uni.cut.value = Math.max(open, birds.hover * 0.64, state.dive || 0)
  uni.filmTime.value = state.liveFlock && state.movie < 2.16 ? -1 : state.movie ?? -1
  uni.mist.value = state.mist
  uni.sunset.value = state.sunset
  const afternoon = 1 - state.sunset
  uni.sun.value.set(0.32 * afternoon, 7 / 43 + 0.166 * afternoon, -1).normalize()
  pose(state, camera)
  camera.layers.enable(plumageLayer)
  camera.layers.enable(3)
  renderer.info.reset()
  pose.shadow(renderer)
  tide.draw(renderer, camera, state.mode)
}
function live(dt) {
  if (movie !== null) {
    movie = manual ? movie + dt : (performance.now() - run) * 0.001
    if (movie >= 15) finish()
    else return display(entry ? diveFrame(movie) : score(movie), dt)
  }
  now += dt
  elapsed += dt
  fly += dt
  for (const k in goal)
    s[k] =
      k === 'mode'
        ? goal[k]
        : mix(
            s[k],
            sideKey && k === 'side' ? 1 : goal[k],
            1 - Math.exp(-dt * (k === 'side' ? 3.6 : 8.3))
          )
  if (following) return display(portraitView(dt), dt)
  const reveal = slash(elapsed)
  if (!auto) {
    const fade = 1 - smooth(0, 0.65, now - interrupted)
    reveal.split = (priorSlash?.split || 0) * fade
    if (priorSlash) reveal.front = priorSlash.front
  }
  reveal.flight = fly
  display({ ...s, ...reveal, cam: origin, clock: now, movie: null }, dt)
}
function animate(time) {
  const dt = last ? clamp((time - last) / 1000, 0, 0.077) : 0
  last = time
  live(dt)
  requestAnimationFrame(animate)
}
function audio(on) {
  $('sound').setAttribute('aria-pressed', String(sound.set(on)))
}
function use() {
  body.classList.add('used')
  if (!muted && !sound.on) audio(true)
}
// Hit-test against the same focal plane as the flock brush, including
// when the visitor has zoomed or orbited away from the default view.
function onEclipse(e) {
  ray.setFromCamera(
    { x: (2 * e.clientX) / innerWidth - 1, y: 1 - (2 * e.clientY) / innerHeight },
    camera
  )
  return !!ray.ray.intersectPlane(plane, point) && Math.hypot(point.x, point.y - 11.91) <= 9.25
}
function dive() {
  if (waitForBird(dive)) return
  const dir = camera.getWorldDirection(new V()).multiplyScalar(43)
  entry = {
    ...s,
    // Basin zoom moves the eye along its orbit. Preserve that lens as
    // the dolly begins, including the portrait adjustment in frame().
    cam: [...camera.position.toArray(), ...dir.add(camera.position).toArray(), origin[6], 0],
  }
  movie = diveStart
  run = performance.now() - 1000 * diveStart
  body.classList.add('playing')
}
function diveFrame(t) {
  const state = score(t)
  joinFlight(state, entry, t)
  if (t < irisCut) {
    state.liveFlock = true
    state.clock = now + t - diveStart
    // Retain the visitor's wake while the camera moves through the gap.
    state.split = Math.max(
      state.split,
      1.35 * smooth(diveStart, 2.22, t) * (1 - smooth(2.35, 3.14, t))
    )
  }
  return state
}
function finish() {
  entry = null
  movie = null
  body.classList.remove('playing')
  birds.reset(now)
  fly = 40
  interrupted = -10
  auto = false
}
function play() {
  if (movie !== null) return finish()
  use()
  if (waitForBird(play)) return
  birds.reset()
  run = performance.now()
  movie = 0
  body.classList.add('playing')
  pending = null
  fingers.clear()
}
function update() {
  $('study').setAttribute('aria-pressed', String(following))
  $('study').querySelector('span').textContent = following ? 'Basin' : 'Starling'
  $('study').setAttribute('aria-label', following ? 'Return to the basin' : 'Study the starling')
  $('study').title = following ? 'Return to basin (S)' : 'Study the starling (S)'
  $('freeze').setAttribute('aria-pressed', String(resting))
  $('freeze').querySelector('span').textContent = resting ? 'Resume' : 'Pause'
  $('freeze').setAttribute('aria-label', resting ? 'Resume flight' : 'Pause wingbeat')
  $('freeze').title = resting ? 'Resume flight (Space)' : 'Pause a wingbeat (Space)'
  $('bars').setAttribute('d', resting ? 'M7 4 20 12 7 20Z' : 'M8 5v14M16 5v14')
  for (const [id, key] of [
    ['weather', 'mist'],
    ['day', 'sunset'],
  ]) {
    const val = Math.round(goal[key] * 100)
    $(id).value = val
    $(id).style.setProperty('--pct', val + '%')
  }
  $('mode').querySelector('span').textContent = ['Beauty', 'Clay', 'Wireframe'][goal.mode]
  $('side').setAttribute('aria-pressed', String(!!goal.side || sideKey))
}
function reset() {
  cancelRequest()
  if (movie !== null) finish()
  auto = false
  interrupted = -10
  fly = 50
  sideKey = false
  if (following) enterStudy(false)
  goal = { ...defaults }
  birds.reset(now)
  body.classList.remove('used', 'hidden')
  hide = false
  update()
}
function demo() {
  use()
  elapsed = 0.45
  fly = pose.launch(camera, fly, 0.45)
  auto = true
  birds.reset(now)
}
function mark(e, first, hover = false) {
  const x = (e.clientX / innerWidth) * 2 - 1,
    y = 1 - (2 * e.clientY) / innerHeight
  if (!hover) pan = clamp(x * 1.9, -1, 1)
  ray.setFromCamera({ x, y }, camera)
  if (!ray.ray.intersectPlane(plane, point)) return
  let dx = point.x,
    dy = point.y - 11.91
  // A sweep across the disc sends the nearby birds past the viewer.
  // Reuse the opening flight and keep single taps reserved for the dive.
  const finger = fingers.get(e.pointerId)
  if (!hover && !first && finger && !finger.tap && !finger.orbit && !finger.swept &&
      !sideKey && !goal.side && Math.abs(goal.yaw) < .18 && goal.zoom < 1.25 &&
      Math.hypot(dx, dy) < 10) {
    if (fly > 4.6) fly = pose.launch(camera, fly, .23)
    finger.swept = true
  }
  birds.stroke(clamp(dx, -20, 20), clamp(dy, -20, 20), first, hover)
}
function controls() {
  $('guide').textContent = basinCue
  const action = {
    study: () => {
      enterStudy()
      canvas.focus({ preventScroll: true })
    },
    freeze: () => {
      toggleBeat()
      canvas.focus({ preventScroll: true })
    },
    mode: () => {
      goal.mode = (goal.mode + 1) % 3
      update()
    },
    sound: () => {
      muted = sound.on
      audio(!muted)
    },
    side: () => {
      goal.side = 1 - goal.side
      update()
    },
    reset,
    reel: play,
    full: () => {
      if (document.fullscreenElement) document.exitFullscreen()
      else document.documentElement.requestFullscreen?.()
    },
  }
  for (const [id, fn] of Object.entries(action)) $(id).onclick = fn
  if (!document.fullscreenEnabled) $('full').hidden = true
  for (const [id, key] of [
    ['weather', 'mist'],
    ['day', 'sunset'],
  ])
    $(id).oninput = (e) => {
      goal[key] = e.target.value / 100
      update()
    }
  canvas.ondblclick = () => {
    if (following && movie === null) orbit.zoom = orbit.zoom > 2 ? 1 : 4.1
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    cancelRequest()
    if (movie !== null) return finish()
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(e.pointerId)
    const orbit = following || e.button !== 0 || e.shiftKey
    fingers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      orbit,
      tap:
        !orbit && e.isPrimary && onEclipse(e)
          ? {
              x: e.clientX,
              y: e.clientY,
              at: e.timeStamp,
              slop: e.pointerType === 'touch' ? 12 : 6,
            }
          : null,
    })
    if (!following) use()
    else body.classList.add('used')
    if (auto && !following) {
      priorSlash = slash(elapsed)
      interrupted = now
      auto = false
    }
    if (fingers.size > 1) {
      pending = null
      birds.release()
      for (const p of fingers.values()) {
        p.orbit = true
        p.tap = null
      }
    } else if (!orbit) {
      if (e.pointerType === 'touch') {
        pending = e
        setTimeout(() => {
          if (pending === e) startTouch()
        }, 95)
      } else mark(e, true)
    }
  }
  canvas.onpointermove = (e) => {
    const p = fingers.get(e.pointerId)
    if (movie !== null) return
    if (!p) {
      if (
        !following &&
        !fingers.size &&
        e.pointerType === 'mouse' &&
        !e.buttons &&
        !e.shiftKey &&
        !sideKey
      )
        mark(e, false, true)
      return
    }
    if (p.tap && Math.hypot(e.clientX - p.tap.x, e.clientY - p.tap.y) > p.tap.slop) p.tap = null
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (pending) {
      if (Math.hypot(dx, dy) < 4) return
      startTouch()
    }
    if (fingers.size === 2) {
      const other = [...fingers.values()].find((q) => q !== p)
      const d = Math.max(3, Math.hypot(other.x - p.x, other.y - p.y))
      changeZoom(Math.hypot(other.x - e.clientX, other.y - e.clientY) / d)
    }
    if (following) {
      if (fingers.size === 1) {
        orbit.yaw -= (dx / innerWidth) * 4.9
        orbit.tilt = clamp(orbit.tilt + (dy / innerHeight) * 3, -1.39, 1.39)
      }
    } else if (p.orbit) {
      goal.yaw = clamp(goal.yaw - (dx / innerWidth) * 1.95, -0.725, 0.725)
      goal.pitch = clamp(goal.pitch + (dy / innerHeight) * 0.98, -0.055, 0.83)
    } else mark(e, false)
    p.x = e.clientX
    p.y = e.clientY
  }
  canvas.onpointerleave = () => {
    if (!fingers.size) birds.release()
  }
  canvas.onpointerup =
    canvas.onlostpointercapture =
    canvas.onpointercancel =
      (e) => {
        const tap = fingers.get(e.pointerId)?.tap
        const launch =
          e.type === 'pointerup' &&
          tap &&
          fingers.size === 1 &&
          !following &&
          movie === null &&
          e.timeStamp - tap.at < 480 &&
          Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= tap.slop &&
          onEclipse(e)
        if (!launch && e.type === 'pointerup') startTouch()
        pending = null
        fingers.delete(e.pointerId)
        birds.release()
        if (launch) dive()
      }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (movie === null) changeZoom(Math.exp(-e.deltaY * (following ? 0.00195 : 0.0011)))
    },
    { passive: false }
  )
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    const k = e.key.toLowerCase()
    if (k === 'escape') {
      cancelRequest()
      if (movie !== null) finish()
      else if (following) enterStudy(false)
      else {
        hide = false
        body.classList.remove('hidden')
      }
      return
    }
    if (movie !== null && k !== 'r' && k !== 'm') return
    if (k === ' ' && e.target.tagName === 'BUTTON') return
    if (k === 'home' && e.target.tagName === 'INPUT') return
    const f = {
      r: play,
      b: action.mode,
      m: action.sound,
      ' ': following ? toggleBeat : demo,
      s: action.study,
      f: action.full,
      home: reset,
      c: () => {
        if (following) return
        sideKey = true
        update()
      },
      h: () => {
        hide = !hide
        body.classList.toggle('hidden', hide)
      },
    }[k]
    if (f) {
      f()
      e.preventDefault()
    }
  })
  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'c') {
      sideKey = false
      update()
    }
  })
  window.addEventListener('blur', () => {
    sideKey = false
    pending = null
    fingers.clear()
    birds.release()
    update()
  })
  window.addEventListener('resize', size)
  update()
}
const loader = new GLTFLoader(), kit = {}
async function loadMesh(url) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Model request failed: ' + response.status)
  const data = url.endsWith('.bin')
    ? new Response(response.body.pipeThrough(new DecompressionStream('gzip')))
    : response
  const glb = await loader.parseAsync(await data.arrayBuffer(), '')
  glb.scene.traverse((o) => {
    if (o.isMesh) kit[o.name] = o
  })
}
function loadDetail() {
  if (loadingDetail) return loadingDetail
  loadingDetail = Promise.all(['/starling.glb', '/wings.glb'].map(loadMesh))
    .then(() => {
      pose.attachDetail()
      detailed = true
      body.dataset.detail = ''
      const action = requested
      cancelRequest()
      action?.()
      if (!manual && !action && !location.hash) {
        // Warm the macro shaders and upload the full bird after first paint.
        // Use a separate camera so a pointer hit test never sees the macro lens.
        const prepare = () => {
          if (movie !== null || following || fingers.size) return
          const shot = score(5.5), preview = camera.clone()
          frame(preview, shot)
          pose(shot)
          pose.shadow(renderer)
          tide.preparePortrait(renderer, scene, preview)
        }
        if (window.requestIdleCallback) window.requestIdleCallback(prepare, { timeout: 1200 })
        else setTimeout(prepare, 400)
      }
    })
    .catch((error) => {
      console.error(error)
      loadingDetail = null
      if (requested) {
        $('guide').textContent = 'Starling unavailable. Tap to retry.'
        requested = null
      }
    })
  return loadingDetail
}
async function start() {
  renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.info.autoReset = false
  await Promise.all(['/architecture.glb', '/figures.glb'].map(loadMesh))
  landscape(scene)
  tide = basin(scene, kit)
  birds = flock(scene, kit.Flock.geometry)
  pose = figures(scene, kit)
  size()
  controls()
  if (manual || location.hash === '#starling' || location.protocol === 'file:') {
    await loadDetail()
    if (!detailed) throw Error('Missing starling')
  }
  display(score(0), 0)
  renderer.info.reset()
  birds.reset()
  fly = 0
  if (!manual && location.hash === '#starling') enterStudy(true)
  window.inspectSun = () => ({
    ...s,
    auto,
    following,
    resting,
    phase,
    lens: { ...lens },
    movie,
    diving: !!entry,
    elapsed,
    open: uni.cut.value,
    hover: birds.hover,
    pressed: birds.energy,
    sound: sound.on,
    flight: fly,
    position: camera.position.toArray(),
    triangles: renderer.info.render.triangles,
  })
  if (manual) {
    window.shot = (t, format = 'image/jpeg') => {
      display(score(t), 0, true)
      return canvas.toDataURL(format, 0.963)
    }
    window.interactionFrame = (dt = 1 / 60, capture = true) => {
      live(dt)
      return capture ? canvas.toDataURL('image/jpeg', 0.959) : null
    }
    window.track = track
  } else requestAnimationFrame(animate)
  body.dataset.ready = ''
  if (!detailed) loadDetail()
  if (!manual) {
    const warmDive = () => birds.prepareDive(renderer, camera)
    if (window.requestIdleCallback) window.requestIdleCallback(warmDive, { timeout: 900 })
    else setTimeout(warmDive, 260)
  }
}
start().catch((e) => {
  console.error(e)
  $('loading').textContent = 'Could not load the scene. Open this file in a WebGL 2 browser.'
})
