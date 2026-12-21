// Run with node tools/clearance.mjs. No browser, WebGL context or network needed.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { basin } from '../src/basin.js'
import { centerZ, span } from '../src/waterline.js'
import { score, frame, origin, joinFlight, diveStart } from '../src/camera.js'
import { figures, flybyEnd, flybyRadius } from '../src/figures.js'
import { flock } from '../src/flock.js'
import { smooth } from '../src/common.js'

const root = new URL('../', import.meta.url)
const read = (name) => readFileSync(new URL(name, root))
const V = T.Vector3,
  kit = {},
  scene = new T.Scene()
for (const name of ['architecture', 'figures', 'starling', 'wings']) {
  const data = Uint8Array.from(read('public/' + name + '.glb'))
  const { scene: models } = await new GLTFLoader().parseAsync(data.buffer, '')
  models.traverse((o) => {
    if (o.isMesh) kit[o.name] = o
  })
}
const tide = basin(scene, kit)
// The wet deck samples the water's mirror. If any individual slab or
// footing enters that pass, its vertical faces flash across the paving.
const deck = scene.getObjectByName('Slab')
const footing = scene.getObjectByName('Footing')
const silhouette = scene.getObjectByName('Pier silhouette')
const views = []
const probeRenderer = {
  setRenderTarget() {},
  render(world, camera) {
    if (world !== scene) return
    views.push(
      [deck, footing, silhouette].filter((m) => m.visible && camera.layers.test(m.layers))
        .map((m) => m.name),
    )
  },
}
tide.draw(probeRenderer, new T.PerspectiveCamera(), 0)
assert.deepEqual(views, [['Pier silhouette'], ['Slab', 'Footing']])
const mask = silhouette.material
assert.equal(mask.blending, T.CustomBlending)
assert.equal(mask.blendSrc, T.ZeroFactor)
assert.equal(mask.blendDst, T.OneFactor)
assert.equal(mask.blendSrcAlpha, T.ZeroFactor)
assert.equal(mask.blendDstAlpha, T.ZeroFactor)
assert.equal(mask.depthWrite, false)

// Read back the actual relief map. Check both curves, the water in the
// aperture, and the joins between the lower flights and the waterline.
const plan = scene.getObjectByName('Parapet').material.uniforms.plan.value.image
function contact(x, z) {
  const u = Math.floor((0.5 + x / span) * plan.width)
  const v = Math.floor((0.5 + (z - centerZ) / span) * plan.height)
  return plan.data[u + plan.width * v] > 0
}
assert(contact(0, 12) && contact(0, 0) && !contact(0, -1))
for (const k of [-1, 1]) {
  for (let x = 4.9; x < 8.5; x += 0.1) assert(contact(k * x, 0), 'Gap under the ring')
  for (const x of [3.2, 4.45, 8.85, 16.4]) assert(!contact(x * k, 0))
  assert(contact(11.5 * k, 1.5) && contact(17.25 * k, 1) && contact(24.5 * k, 3.8))
}
const stone = scene.children.filter((o) => o.isInstancedMesh)
flock(scene, kit.Flock.geometry)
const cloud = scene.getObjectByName('Murmuration')
const pose = figures(scene, kit)
const heroes = scene.children.filter((o) => o.isGroup)
const watcher = scene.getObjectByName('Watcher')
const observed = new T.Box3().setFromObject(watcher)
const coat = watcher.material.vertexShader.replace(/\s/g, '')
assert(
  coat.includes('skirt*(.026*sin(clock*4.+p.z*13.)+.015*cos(clock*7.))') &&
    coat.includes('skirt*.025*cos('),
)
observed.expandByVector(new V(0.041, 0, 0.025))
assert.equal(heroes.length, 4)
assert.equal(cloud.count, 6144)
function radius(mesh) {
  let r = 0
  const p = new V(),
    attr = mesh.geometry.attributes.position
  for (let i = 0; i < attr.count; i++) r = Math.max(r, p.fromBufferAttribute(attr, i).length())
  return r
}
// Rotations about a nonzero wrist preserve distance to that wrist. Bound
// every flex and sweep via the triangle inequality, independent of phase.
let birdR = 0
for (const [name, mesh] of Object.entries(kit)) {
  if (name.startsWith('Royal')) {
    const pivot = new V(0.038, 0.008, 0)
    const xyz = mesh.geometry.attributes.position
    pivot.z = Math.sign(xyz.getZ(0)) * 0.185
    const pos = new V()
    // Bound the buried socket, curved upper arm, then wrist and tip.
    const side = Math.sign(pivot.z),
      root = new V(0, 0.004, side * 0.024)
    for (let i = 0; i < xyz.count; i++) {
      pos.fromBufferAttribute(xyz, i)
      const reach = Math.min(0.099, Math.max(0, Math.abs(pos.z) - 0.024))
      const exit = new V(0, 0.004, side * (0.024 + reach))
      const outboard =
        Math.abs(pos.z) <= 0.145
          ? exit.distanceTo(pos)
          : exit.distanceTo(pivot) + pos.distanceTo(pivot)
      birdR = Math.max(birdR, root.length() + reach + outboard)
    }
  } else if (/^(Star|Bird|Wing)/.test(name)) {
    birdR = Math.max(
      birdR,
      radius(mesh) * (name === 'StarTail' ? 1.12 : 1) + (name === 'StarTail' ? 0.014 : 0),
    )
  }
}
const nearMesh = scene.getObjectByName('Murmuration · Flyby')
assert(nearMesh && nearMesh.count === cloud.count && radius(nearMesh) <= radius(cloud))

// Derive solid bounds from the actual runtime batches. Fill all seams, holes
// and bevels, so a positive gap to these proxies implies a positive mesh gap.
const obstacles = [],
  counts = {}
let ry, inner, outer, depth
for (const batch of stone) {
  const { name, geometry: g } = batch
  g.computeBoundingBox()
  counts[name] = (counts[name] || 0) + batch.count
  for (let i = 0; i < batch.count; i++) {
    const tr = new T.Matrix4()
    batch.getMatrixAt(i, tr)
    const box = g.boundingBox.clone().applyMatrix4(tr)
    if (name !== 'Wedge') {
      // Rotated bays fill only a fraction of a world-aligned box. Keep that
      // broad bound for the flock and measure sphere clearance in bay axes.
      const rotation = new T.Matrix4().extractRotation(tr)
      const scale = new V().setFromMatrixScale(tr)
      const center = g.boundingBox.getCenter(new V()).applyMatrix4(tr)
      const half = g.boundingBox.getSize(new V()).multiply(scale).multiplyScalar(0.5)
      const intoBay = rotation.transpose()
      const relative = new V()
      const distance = (point) => {
        relative.subVectors(point, center).applyMatrix4(intoBay)
        return Math.sqrt(
          Math.max(0, Math.abs(relative.x) - half.x) ** 2 +
            Math.max(0, Math.abs(relative.y) - half.y) ** 2 +
            Math.max(0, Math.abs(relative.z) - half.z) ** 2,
        )
      }
      obstacles.push({ name, box, distance })
    } else {
      const m = tr.elements
      ry ??= m[13]
      assert(Math.hypot(m[12], m[13] - ry, m[14], m[2], m[6], m[8], m[9], m[10] - 1) < 1e-6)
      assert(
        Math.abs(Math.hypot(m[0], m[1]) - 1) < 1e-6 &&
          Math.abs(m[0] - m[5]) + Math.abs(m[1] + m[4]) < 1e-6,
      )
      inner = g.boundingBox.min.x - 0.0001
      outer =
        Math.hypot(g.boundingBox.max.x, Math.max(-g.boundingBox.min.y, g.boundingBox.max.y)) +
        0.0001
      depth = Math.max(-box.min.z, box.max.z)
    }
  }
}
for (const key of ['Wedge', 'Slab', 'Buttress', 'Stair', 'Post', 'Wall']) assert(counts[key] > 0)
function ringGap(p) {
  const r = Math.hypot(p.x, p.y - ry)
  return Math.hypot(Math.max(0, inner - r, r - outer), Math.max(0, Math.abs(p.z) - depth))
}

// Analytic, independent of boid position, pressure field and wing phase.
// Fail closed if shader constraints or deformation methods change.
const shader = cloud.material.vertexShader.replace(/\s/g, '')
function params(rx) {
  const m = shader.match(rx)
  assert(m, 'Update clearance bounds for the current vertex shader: ' + rx)
  return m.slice(1).map(Number)
}
const [base, gain] = params(
  /floatsize=\(([.\d]+)\+phase.z\*([.\d]+)-[.\d]+\*part\)\*mix\(1\.,0?\.\d+,edge\);/,
)
const [zClamp] = params(/p\.z=clamp\(p\.z,-[.\d]+,([.\d]+)\);/)
const [translation] = params(/p\.z-=([.\d]+);/)
const [y0, pulse, rise, start, end] = params(
  /p\.y=max\(p\.y,([.\d]+)\+([.\d]+)\*pulse\+([.\d]+)\*smoothstep\(([.\d]+),([.\d]+),abs\(p\.x\)\)\);/,
)
const wallGuard = shader.match(
  /p\.y=max\(p\.y,([.\d]+)\*smoothstep\(([.\d]+),([.\d]+),abs\(p\.x\)\)\);/,
)
const [high, a, b] = wallGuard ? wallGuard.slice(1).map(Number) : [0, 0, 1]
assert(
  end > start &&
    b > a &&
    shader.includes('w=p+b*size;') &&
    shader.includes('floatpart=min(split,1.);'),
)
const phase = cloud.geometry.attributes.phase
for (let i = 0; i < phase.count; i++) assert(phase.getZ(i) >= 0 && phase.getZ(i) <= 1)
const maxZ = zClamp - translation,
  maxR = radius(cloud) * (base + gain) + 0.0001
const minY = (x) => Math.max(y0 - pulse + rise * smooth(start, end, x), high * smooth(a, b, x))
const guaranteed = {
  Wedge: -depth - maxZ - maxR,
  water: minY(0) - maxR,
  observer: observed.min.z - maxZ - maxR,
}
// Partition abs(x) into intervals. On each, the increasing floor is bounded
// by its value at the left endpoint. The final interval extends to infinity.
for (const { name, box } of obstacles) {
  const xmin = Math.max(0, box.min.x, -box.max.x),
    xmax = Math.max(-box.min.x, box.max.x)
  const finish = Math.max(end, b)
  let gap = Infinity
  for (let i = 0; i <= 1000; i++) {
    const x = (i * finish) / 1000,
      x2 = i === 1000 ? Infinity : ((i + 1) * finish) / 1000
    gap = Math.min(
      gap,
      Math.hypot(
        Math.max(0, xmin - x2, x - xmax),
        Math.max(0, minY(x) - box.max.y),
        Math.max(0, box.min.z - maxZ),
      ) - maxR,
    )
  }
  guaranteed[name] = Math.min(guaranteed[name] ?? Infinity, gap)
}

// Cover the terrain with tight boxes for the orbit, dive and flybys.
// Assign each triangle once by its centre, but include all three corners
// in the bounds so faces across tile borders are covered on both sides.
const terrain = scene.getObjectByName('Cut banks').geometry
const tiles = new Map()
const face = new T.Triangle()
const centroid = new V()
for (let i = 0; i < terrain.index.count; i += 3) {
  const { position } = terrain.attributes
  const idx = terrain.index.array
  face.a.fromBufferAttribute(position, idx[i])
  face.b.fromBufferAttribute(position, idx[i + 1])
  face.c.fromBufferAttribute(position, idx[i + 2])
  assert(face.getArea() > 0, 'Degenerate triangle in the banks')
  face.getMidpoint(centroid)
  const key = Math.floor(centroid.x / 6) + ',' + Math.floor(centroid.z / 4)
  if (!tiles.has(key)) tiles.set(key, new T.Box3())
  tiles.get(key).expandByPoint(face.a).expandByPoint(face.b).expandByPoint(face.c)
}
assert(tiles.size > 0)
for (const box of tiles.values()) {
  obstacles.push({ name: 'terrain', box, distance: (p) => box.distanceToPoint(p) })
}

const near = Number(
  read('src/main.js')
    .toString()
    .replace(/\s/g, '')
    .match(/PerspectiveCamera\([^,]+,[^,]+,([.\d]+),/)[1],
)
const cameras = [16 / 9, 9 / 16, 390 / 844].map(
  (aspect) => new T.PerspectiveCamera(42, aspect, near, 355),
)
const hz = 240
const samples = new Set(Array.from({ length: 15 * hz + 1 }, (_, i) => i / hz))
for (const t of [1.62, 4.35, 10.02]) {
  samples.add(t - 1e-7)
  samples.add(t)
}
const minima = {},
  visible = heroes.map(() => 0)
function check(key, m, t, id) {
  assert(Number.isFinite(m), key)
  if (!minima[key] || m < minima[key].gap) minima[key] = { gap: m, seconds: t, bird: id }
}
function testPoint(p, r, t, id) {
  const tag = id === undefined ? 'camera' : 'hero'
  check(tag + '.Wedge', ringGap(p) - r, t, id)
  check(tag + '.water', p.y - r, t, id)
  check(tag + '.observer', observed.distanceToPoint(p) - r, t, id)
  for (const { name, distance } of obstacles) check(tag + '.' + name, distance(p) - r, t, id)
}
for (const t of [...samples].sort((a, b) => a - b)) {
  const s = score(t)
  const buffer = Math.max(
    ...cameras.map((c) => {
      frame(c, s)
      // Include the portrait and landscape off-axis lens shifts.
      let reach = 0
      for (const x of [-1, 1]) {
        for (const y of [-1, 1])
          reach = Math.max(reach, new V(x, y, -1).applyMatrix4(c.projectionMatrixInverse).length())
      }
      return reach
    }),
  )
  const eye = cameras[0].position
  testPoint(eye, buffer, t)
  pose(s)
  heroes.forEach((g, i) => {
    if (!g.visible || g.scale.x <= 0) return
    visible[i]++
    for (const child of g.children)
      assert(child.position.length() === 0 && child.scale.equals(new V(1, 1, 1)))
    const r = birdR * Math.max(...g.scale.toArray())
    testPoint(g.position, r, t, i + 1)
    check('camera.hero', g.position.distanceTo(eye) - buffer - r, t, i + 1)
  })
}
// Test the interactive pass separately from the portrait reel.
assert.deepEqual(visible.slice(0, 3), [0, 0, 0])
assert(visible[3] > 0)
const frusta = cameras.map((c) => {
  frame(c, { cam: origin, movie: null, yaw: 0, pitch: 0, side: 0, zoom: 1 })
  c.updateMatrixWorld()
  return new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
  )
})
const sizes = []
const flybys = heroes.slice(0, 3)
for (let tick = 0; tick <= (flybyEnd + 0.1) * hz; tick++) {
  const flight = tick / hz
  pose({ flight, mode: 0 })
  flybys.forEach((bird, i) => {
    if (!tick) sizes.push(bird.scale.x)
    assert.equal(bird.scale.x, sizes[i])
    if (bird.visible) {
      testPoint(bird.position, birdR * sizes[i], flight, i + 1)
      return
    }
    const bounds = new T.Sphere(bird.position, birdR * sizes[i])
    assert(
      frusta.every((f) => !f.intersectsSphere(bounds)),
      'Flyby hidden in frame',
    )
  })
}
// At the end of the extended pass no wing (or reflected wing) may be
// clipped by the time gate, including from a wide oblique viewpoint.
const exitView = new T.PerspectiveCamera(42, 1, near, 355)
const frustum = new T.Frustum()
let exitViews = 0
pose({ flight: flybyEnd - 1 / hz, mode: 0 })
for (const aspect of [390 / 844, 16 / 9, 64 / 27, 32 / 9]) {
  exitView.aspect = aspect
  for (let j = 0; j <= 24; j++)
    for (const pitch of [-0.055, 0.18, 0.5, 0.83]) {
      for (const side of [0, 1])
        for (const zoom of [0.71, 1, 1.9]) {
          frame(exitView, {
            cam: origin,
            movie: null,
            yaw: -0.725 + (j * 1.45) / 24,
            pitch,
            side,
            zoom,
          })
          frustum.setFromProjectionMatrix(
            new T.Matrix4().multiplyMatrices(
              exitView.projectionMatrix,
              exitView.matrixWorldInverse,
            ),
          )
          for (const bird of flybys) {
            const sphere = new T.Sphere(bird.position.clone(), birdR * bird.scale.x)
            for (const sign of [1, -1]) {
              sphere.center.y = sign * bird.position.y
              assert(
                !frustum.intersectsSphere(sphere),
                'Flyby still visible at the end of the pass',
              )
            }
          }
          exitViews++
        }
    }
}
// Replaying during an exposed bank must not restart the visible birds.
assert(flybyRadius >= birdR, 'Increase the flyby culling radius')
const wideView = { cam: origin, movie: null, yaw: 0, pitch: 0, zoom: 0.71, side: 1 }
exitView.aspect = 16 / 9
frame(exitView, wideView)
pose({ flight: 4.607, mode: 0 }, exitView)
assert(flybys.some((g) => g.visible))
assert.equal(pose.launch(exitView, 4.607, 0.23), 4.607)
frame(exitView, { ...wideView, zoom: 1, side: 0 })
assert.equal(pose.launch(exitView, 50, 0.23), 0.23)
pose({ flight: 1.48, mode: 0 }, exitView)
assert(flybys.every((g) => g.visible))
// The nearest possible camera height is above the walkway. For higher
// masonry include the full vertical span, independent of inclination.
// Bound the intervals between samples by the maximum radial and arc travel.
const orbit = { gap: Infinity, samples: 0 }
const d0 = 43 / 1.9,
  d1 = 43 / 0.71
const margin = 0.15 + (d1 - d0) / 160 + (0.725 * d1) / 180
const probe = new V()
const banks = obstacles.filter(({ box }) => box.max.y > 1)
for (let i = 0; i <= 180; i++) {
  const yaw = -0.725 + (i * 1.45) / 180
  for (let j = 0; j <= 80; j++) {
    const range = d0 + ((d1 - d0) * j) / 80
    probe.set(Math.sin(yaw) * range, 0, Math.cos(yaw) * range)
    orbit.samples++
    for (const { name, box, distance } of banks) {
      probe.y = Math.max(box.min.y, Math.min(box.max.y, 1.29))
      const gap = distance(probe) - margin
      if (gap < orbit.gap) Object.assign(orbit, { gap, yaw, range, name })
    }
  }
}
assert(orbit.gap > 0, 'Orbit intersects a bank: ' + JSON.stringify(orbit))
// Check the seams where an interactive dive joins and leaves the rail.
// The eye must keep moving toward the arch, then return to the exact
// viewing ray and field of view from which the user clicked.
const dive = { starts: 0, samples: 0, observer: Infinity, stone: Infinity, maxStep: 0 }
const view = new T.PerspectiveCamera(42, 16 / 9, near, 355)
const point = new V()
const track = []
for (let tick = 0; tick < 15 * hz; tick++) {
  const t = tick / hz
  if (t < diveStart || (t >= 4.35 && t < 10.02)) continue
  track.push([t, score(t).cam])
}
for (const zoom of [0.71, 1, 1.33, 1.62, 1.9])
  for (const yaw of [-0.725, -0.44, 0, 0.44, 0.725]) {
    for (const pitch of [-0.055, 0, 0.83])
      for (const side of [0, 1]) {
        frame(view, { cam: origin, movie: null, yaw, pitch, zoom, side })
        const start = view.position.clone(),
          look = view.quaternion.clone(),
          fov = view.fov
        const target = view.getWorldDirection(new V()).multiplyScalar(43).add(start)
        const entry = {
          cam: [...start.toArray(), ...target.toArray(), origin[6], 0],
          sunset: 1,
          mist: 0.09,
          mode: 0,
        }
        for (const t of [diveStart, 15]) {
          const state = score(t)
          joinFlight(state, entry, t)
          frame(view, state)
          assert(
            view.position.distanceTo(start) < 1e-6 &&
              view.quaternion.angleTo(look) < 1e-6 &&
              Math.abs(view.fov - fov) < 1e-6,
          )
        }
        dive.starts++
        let prev, lastTime
        const obstaclesInPath = banks.filter(
          ({ box }) =>
            box.min.x <= Math.max(3, start.x + 0.3) &&
            box.max.x >= Math.min(-4, start.x - 0.3) &&
            box.min.z <= Math.max(44, start.z + 0.3) &&
            box.max.z > 3,
        )
        for (const [t, cam] of track) {
          const state = { cam: cam.slice(), sunset: 1, mist: 0.09, mode: 0 }
          joinFlight(state, entry, t)
          point.fromArray(state.cam)
          dive.samples++
          if (prev && t - lastTime < 0.02) {
            if (t < 4.35) assert(point.z <= prev.z + 1e-6, 'Dive moved backward')
            dive.maxStep = Math.max(dive.maxStep, point.distanceTo(prev))
          }
          prev ??= new V()
          prev.copy(point)
          lastTime = t
          dive.observer = Math.min(dive.observer, observed.distanceToPoint(point) - 0.15)
          dive.stone = Math.min(dive.stone, ringGap(point) - 0.15, point.y - 0.55)
          if (point.z > 10 && Math.abs(point.x) > 12)
            for (const o of obstaclesInPath)
              dive.stone = Math.min(dive.stone, o.distance(point) - 0.15)
        }
      }
  }
assert(dive.observer > 0 && dive.stone > 0 && dive.maxStep < 0.55, JSON.stringify(dive))
const pass =
  Object.values(minima).every((m) => m.gap > 0) && Object.values(guaranteed).every((v) => v > 0)
const report = {
  pass,
  units: 'meters',
  stoneInstances: counts,
  terrainTriangles: terrain.index.count / 3,
  orbit,
  exitViews,
  dive,
  reel: {
    seconds: 15,
    hz,
    samples: samples.size,
    visibleHeroSamples: visible,
    near,
    starlingEnvelopeRadius: birdR,
    aspects: ['16:9', '9:16', '390:844'],
    minima,
  },
  flock: {
    instances: cloud.count,
    approachTriangles: nearMesh.geometry.index.count / 3,
    distantTriangles: cloud.geometry.index.count / 3,
    centerZMax: maxZ,
    centerYMin: minY(0),
    wingEnvelopeRadius: maxR,
    guaranteedMinima: guaranteed,
  },
  scope: [
    'Positive values are conservative distances after subtracting the enclosing sphere of the camera near plane, bird or both.',
    'Reel and foreground birds sampled at 240 Hz with extra cut samples. Wings rotate inside a pivot sphere, and the observer box includes coat displacement.',
    'Solid annulus encloses the ring. All other castings use individual oriented boxes for the flight paths and world bounds for the flock. The flock guarantee uses monotone shader floors, depth and maximum wing scale, including interactive strokes.',
    'Exit checks include the reflected wing envelopes at the last visible tick. They span 390:844, 16:9, 64:27 and 32:9.',
    'Orbit bounds cover the masonry and the rocky banks across the interactive zoom and azimuth range. The dive samples check rail joins at selected zoom, pitch, yaw and side combinations. Terrain tiles are tested against the camera and foreground birds only.',
    'Excludes contacts between birds, camera versus distant flock, joins between static parts, nonstandard camera paths and continuous collision detection between sample times. A failed bound requires inspection and is not proof of intersection.',
  ],
}
mkdirSync(new URL('proof/', root), { recursive: true })
const json = JSON.stringify(report, (_, v) => (typeof v === 'number' ? +v.toFixed(7) : v), 2) + '\n'
writeFileSync(new URL('proof/clearance.json', root), json)
console.log(json)
if (!pass) process.exitCode = 1
