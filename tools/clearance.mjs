// Run with node tools/clearance.mjs. No browser, WebGL context or network needed.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { basin } from '../src/basin.js'
import { score, frame, origin } from '../src/camera.js'
import { figures } from '../src/figures.js'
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
basin(scene, kit)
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
    if (name !== 'Wedge') obstacles.push({ name, box })
    else {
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
  for (const { name, box } of obstacles) check(tag + '.' + name, box.distanceToPoint(p) - r, t, id)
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
for (let tick = 0; tick <= 5 * hz; tick++) {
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
    assert(frusta.every((f) => !f.intersectsSphere(bounds)), 'Flyby hidden in frame')
  })
}
const pass =
  Object.values(minima).every((m) => m.gap > 0) && Object.values(guaranteed).every((v) => v > 0)
const report = {
  pass,
  units: 'meters',
  stoneInstances: counts,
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
    'Solid annulus encloses the ring. All other castings use individual world-space boxes. The flock guarantee uses monotone shader floors, depth and maximum wing scale, including interactive strokes.',
    'Excludes contacts between birds, camera versus distant flock, joins between static parts, free camera moves and continuous collision detection between sample times. A failed bound requires inspection and is not proof of intersection.',
  ],
}
mkdirSync(new URL('proof/', root), { recursive: true })
const json = JSON.stringify(report, (_, v) => (typeof v === 'number' ? +v.toFixed(7) : v), 2) + '\n'
writeFileSync(new URL('proof/clearance.json', root), json)
console.log(json)
if (!pass) process.exitCode = 1
