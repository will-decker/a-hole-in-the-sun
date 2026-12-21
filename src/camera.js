import { irisCut } from './gesture.js'
import { V, mix, smooth, clamp } from './common.js'
import * as T from 'three'
export const origin = [0, 2.5, 43, 0, 8, 0, 41.8, 0]
const back = new T.CatmullRomCurve3(
  [
    [-3.88, 9.53, -3.58],
    [-1.96, 10.13, 1.4],
    [0.35, 8.26, 9.8],
    [1.5, 5.69, 21],
    [0, 2.5, 43],
  ].map((p) => new V(...p)),
  false,
  'catmullrom',
  0.4,
)
export function slash(t) {
  return {
    split: smooth(0.49, 0.91, t) * (1 - smooth(4.76, 6.14, t)),
    front: mix(-12, 13, smooth(0.48, 1.21, t)),
    flight: t,
  }
}

// A long lens starts level with the eye and then eases back for the wingbeat.
// Changing focal length keeps the front element clear of the near wing.
export function portrait(subject, yaw, tilt, focus, fov, roll = 0, distance = 2.15) {
  const a = subject.x - 0.067 + 0.313 * focus
  const b = subject.y + 0.085 - 0.012 * focus
  const c = subject.z + 0.043 * focus
  return [
    a + distance * Math.sin(yaw) * Math.cos(tilt),
    b + distance * Math.sin(tilt),
    c + distance * Math.cos(yaw) * Math.cos(tilt),
    a,
    b,
    c,
    fov,
    roll,
  ]
}
export function score(t) {
  const returning = smooth(9.48, 14.86, t)
  let study = null,
    cam = origin,
    phase = 0,
    bank = 0,
    heading = 0,
    lift = 0
  let macro = 0
  if (t < irisCut) {
    // Ease in, skim the causeway, then travel along the shaft of sunlight.
    // The last section of track is straight and coincident with the sun.
    const u = clamp((t - 1.62) / (irisCut - 1.62))
    const progress = u * u * (2.48 - 1.48 * u)
    const track = 58.4 * progress
    const arc = Math.sin(Math.PI * progress) ** 2 * (1 - smooth(0.48, 0.83, progress))
    const x = 1.43 * arc,
      z = 43 - track
    const y = 2.5 + (7 / 43) * track - 3.81 * arc
    const aim = smooth(1.73, 3.67, t)
    const tx = x - 2.51 * arc
    const ty = y + 5.5 + 1.5 * aim + 6.7 * arc
    cam = [
      x,
      y,
      z,
      tx,
      ty,
      z - 43,
      41.8 + 16.4 * smooth(1.76, 3.61, t) - 31.1 * smooth(3.77, 4.48, t),
      -0.175 * Math.sin(progress * Math.PI) + 0.11 * Math.sin(progress * Math.PI * 2),
    ]
  } else if (t < 10.02) {
    const q = t - 5.18,
      widen = smooth(5.58, 6.94, t),
      banking = smooth(6.7, 9.92, t)
    const arc = smooth(5.18, 10.02, t)
    study = new V(-9.4 + q * 1.89, 16.96 + 0.28 * Math.sin(q * 1.71), 7.1 + q * 0.58)
    phase = 0.67 + 0.882 * q + 1.54 * smooth(6.79, 7.52, t) + 3.05 * smooth(8.29, 9.72, t)
    heading = -0.025 + 0.22 * Math.sin(arc * 3.56)
    lift = 0.077 + 0.154 * widen - 0.115 * banking
    bank = 0.31 - 0.66 * banking + 0.11 * Math.sin(q * 1.28)
    const yaw = 0.395 + 0.8 * arc + 0.174 * Math.sin(q * 1.21)
    const tilt = -0.022 - 0.16 * widen + 0.32 * banking
    cam = portrait(
      study,
      yaw,
      tilt,
      1 - widen,
      10.3 - 2.25 * smooth(5.18, 5.91, t) + 29.52 * widen + 2.64 * banking,
      0.037 + 0.085 * Math.sin(arc * 6.28),
      2.12 + 0.28 * banking,
    )
    const trim = widen * (0.148 * Math.sin(phase) - 0.058)
    cam[1] += trim
    cam[4] += trim
    // Aim at the cornea in model space through the bank. Interpolate
    // the focal length in stops so that the reveal starts gently.
    const follow = 1 - smooth(4.89, 6.03, t)
    macro = 1 - smooth(4.93, 6.2, t)
    if (follow > 0) {
      const eye = new V(0.1347, 0.0354, 0.0371)
        .addScaledVector(new V(0.295, 0.166, 1).normalize(), 0.0041)
        .multiplyScalar(1.83)
        .applyEuler(new T.Euler(bank, heading, lift, 'ZYX'))
        .add(study)
      const drift = 0.0015 * Math.sin((t - irisCut) * 4.1)
      const center = [eye.x + drift, eye.y, eye.z]
      for (let k = 0; k < 3; k++) {
        const shift = (center[k] - cam[k + 3]) * follow
        cam[k] += shift
        cam[k + 3] += shift
      }
      const close = 1.211 + 0.081 * Math.exp(-9 * (t - irisCut))
      cam[6] = Math.exp(mix(Math.log(close), Math.log(cam[6]), smooth(4.75, 5.96, t)))
    }
  } else if (t >= 10.02) {
    const a = back.getPoint(returning)
    cam = [
      ...a.toArray(),
      0,
      mix(11.64, 8, returning),
      -12 * (1 - returning),
      mix(63, 41.8, returning),
      0.091 * (1 - returning),
    ]
  }
  const glint = smooth(8.67, 10.13, t) * (1 - smooth(11.33, 14.78, t))
  const s = slash(t)
  return {
    ...s,
    flight: 40,
    macro,
    dive: smooth(2.68, 3.72, t) * (1 - smooth(4.35, 4.46, t)),
    movie: t,
    study,
    phase,
    bank,
    heading,
    lift,
    cam,
    front: t < 6 ? s.front : 13,
    split: 2.24 * smooth(1.99, 3.41, t) * (1 - smooth(3.58, 4.23, t)) + glint * 2.43,
    mode: t >= 7.11 && t < 7.85 ? 2 : t >= 7.85 && t < 8.46 ? 1 : 0,
    sunset: 1 - smooth(7.98, 8.47, t) + smooth(9.15, 10.86, t),
    mist: 0.09 + 0.76 * (smooth(7.9, 8.56, t) - smooth(9.11, 10.94, t)),
    loop: 1 - smooth(0, 0.84, t) + smooth(13.24, 15, t),
    clock: t >= 10.02 ? t - 15 : t,
  }
}
export const diveStart = 1.62
// Join an arbitrary basin view to the fixed flight, then return to that
// same viewpoint. For a close start, shorten the part of the rail in
// front of the arch instead of trucking back out to the original camera.
export function joinFlight(state, entry, t) {
  if (t >= irisCut && t < 10.02) return
  const weight = t < irisCut ? 1 - smooth(diveStart, 2.55, t) : smooth(11.8, 14.86, t)
  const cam = state.cam
  const shorter = Math.max(0, origin[2] - entry.cam[2])
  const offset = shorter * clamp(cam[2] / origin[2]) ** 1.32
  cam[2] -= offset
  cam[5] -= offset
  for (let i = 0; i < cam.length; i++) cam[i] = mix(cam[i], entry.cam[i], weight)
  for (const key of ['sunset', 'mist']) state[key] = mix(state[key], entry[key], weight)
  state.mode = entry.mode
}
export function frame(cam, s) {
  let [x, y, z, tx, ty, tz, fov, roll] = s.cam
  if (s.movie === null && !s.study) {
    const yaw = clamp(s.yaw + s.side * 0.635, -0.725, 0.725),
      el = s.pitch + s.side * 0.21
    const dist = 43 / s.zoom
    x = Math.sin(yaw) * dist
    z = Math.cos(yaw) * dist
    y = 2.5 + el * 22
    ty = 8 + s.pitch * 2
    tx = -1.76 * yaw
  }
  cam.position.set(x, y, z)
  cam.lookAt(tx, ty, tz)
  cam.rotateZ(roll)
  const a = cam.aspect
  // Keep the full aperture visible on a portrait display.
  // Give the head room to lead on the wide shot. In portrait the initial
  // macro stays tight and we open up for the full span on the downstroke.
  let width = 0.964 + 0.036 * (s.dive || 0)
  if (s.study) {
    if (s.movie === null) width = 1.22
    else
      width =
        1.189 -
        0.097 * smooth(6.56, 7.82, s.movie) +
        0.048 * smooth(8.23, 8.79, s.movie) -
        0.178 * smooth(8.93, 9.28, s.movie) +
        0.16 * smooth(9.34, 9.96, s.movie)
  }
  if (s.macro) width = mix(width, 1, s.macro)
  const v = Math.tan((fov * Math.PI) / 360) * Math.max(1, width / a)
  cam.fov = (Math.atan(v) * 360) / Math.PI
  cam.updateProjectionMatrix()
  if (s.study && s.movie !== null) {
    const t = s.movie
    const portrait = 1 - smooth(0.85, 1.47, a)
    const extend = smooth(5.89, 6.53, t)
    const tuck = smooth(7.13, 7.58, t)
    const down = smooth(8.23, 8.78, t)
    const up = smooth(8.78, 9.26, t)
    const horizontal =
      -0.118 * (1 - extend) + 0.157 * extend - 0.08 * tuck + 0.096 * down - 0.186 * up
    const vertical = 0.036 * (extend - tuck) - 0.159 * tuck + 0.382 * up
    cam.projectionMatrix.elements[8] -= horizontal * (0.28 + 0.72 * portrait) * (1 - (s.macro || 0))
    cam.projectionMatrix.elements[9] += vertical * (1 - 0.58 * portrait)
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  }
  cam.updateMatrixWorld()
}
