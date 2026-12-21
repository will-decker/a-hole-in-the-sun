import { pointer, press, release, irisCut } from './gesture.js'
// Steering is measured on the plane of the eclipse. Each bird has its own
// position, velocity, bank, reaction time and memory of the last disturbance.
import { clamp, smooth, tau, random } from './common.js'
const { sin, cos, sqrt, max, min, floor, abs } = Math
export const count = 6144
const step = 1 / 36,
  side = 32,
  layer = side * side
const cell = 1.92
const array = (size = count) => new Float32Array(size)

// A stroke is a series of capsules. A quick click remains in the field long
// enough for birds to notice it. A motionless mouse casts no ongoing pressure.
function disturbances() {
  const res = 112,
    k = res / 28,
    area = res * res
  const ax = array(area),
    ay = array(area),
    power = array(area),
    drift = array(area)
  let pulses = [],
    history = [],
    lastPoint = null,
    energy = 0,
    time = 0,
    motion = 0
  function add(x, y, first = false, hover = false) {
    if (first && !hover && Math.hypot(x, y) < 10.15) {
      pulses.push({ x, y, t: time })
      if (pulses.length > 2) pulses.shift()
    }
    let prev =
      first || !lastPoint || lastPoint.hover !== hover || (hover && time - lastPoint.t > 0.115)
        ? null
        : lastPoint
    const dx = prev ? x - prev.x : 0,
      dy = prev ? y - prev.y : 0,
      len = Math.hypot(dx, dy)
    if (prev && len < (hover ? 0.15 : 0.105)) return
    if (hover && len > 8) prev = null
    const speed = prev ? min(1, len / (max(0.013, time - prev.t) * 43)) : 0.3
    const meet = {
      x,
      y,
      fromX: prev ? prev.x : x,
      fromY: prev ? prev.y : y,
      t: time,
      hover,
      speed,
      up: hover ? time : null,
    }
    lastPoint = meet
    if (Math.hypot(x, y) > 13 && Math.hypot(meet.fromX, meet.fromY) > 13) return
    history.push(meet)
    if (history.length > 84) history.shift()
  }
  function release() {
    lastPoint = null
    for (const p of history) p.up ??= time
  }
  function reset() {
    lastPoint = null
    pulses = []
    history = []
    time = energy = motion = 0
    power.fill(0)
  }
  function advance() {
    time += step
    if (pulses.length && time - pulses[0].t > 1.39) pulses.shift()
    energy = motion = 0
    if (!history.length) return
    power.fill(0)
    history = history.filter((p) => p.up == null || time - p.up < (p.hover ? 0.68 : 1.86))
    for (const p of history) {
      const age = time - p.t,
        h = p.hover
      const fade = p.up == null ? 1 : 1 - smooth(h ? 0.08 : 0.27, h ? 0.672 : 1.72, time - p.up)
      const ramp = smooth(0, h ? 0.043 : 0.115, age)
      const kick = h
        ? 0.421 + 0.226 * p.speed
        : 0.77 + 0.46 * Math.exp(-age * 3.6) + 0.22 * smooth(0.12, 0.79, age)
      const rad = h ? 2.56 + p.speed * 0.87 : 3.26 + 0.78 * smooth(0.04, 0.98, age)
      const reach = min(rad, 0.9 + age * (h ? 34 : 18))
      const dx = p.x - p.fromX,
        dy = p.y - p.fromY,
        d2 = dx * dx + dy * dy
      const closest = d2 ? clamp(-(p.fromX * dx + p.fromY * dy) / d2) : 0
      if (Math.hypot(p.fromX + dx * closest, p.fromY + dy * closest) > 10.65) continue
      const amount = fade * ramp * kick
      if (h) motion = max(motion, amount * 0.68)
      else energy = max(energy, amount)
      const lx = max(0, floor((min(p.x, p.fromX) - reach + 14) * k)),
        rx = min(res, Math.ceil((max(p.x, p.fromX) + reach + 14) * k))
      const ly = max(0, floor((min(p.y, p.fromY) - reach + 14) * k)),
        ry = min(res, Math.ceil((max(p.y, p.fromY) + reach + 14) * k))
      for (let j = ly; j < ry; j++) {
        for (let i = lx; i < rx; i++) {
          const X = (i + 0.5) / k - 14 - p.fromX,
            Y = (j + 0.5) / k - 14 - p.fromY
          const f = d2 ? clamp((X * dx + Y * dy) / d2) : 0
          const u = X - dx * f,
            v = Y - dy * f,
            d = sqrt(u * u + v * v + 0.0006)
          if (d >= reach) continue
          const id = i + j * res
          const force = amount * (1 - smooth(0.12, rad, d)) * (1 - smooth(reach * 0.61, reach, d))
          if (force <= power[id]) continue
          power[id] = force
          ax[id] = u / d
          ay[id] = v / d
          drift[id] = h ? 0.27 : 0.87
        }
      }
    }
  }
  return {
    get pulses() {
      return pulses
    },
    get time() {
      return time
    },
    add,
    release,
    advance,
    reset,
    power,
    ax,
    ay,
    drift,
    index: (x, y) =>
      x <= -14 || x >= 14 || y <= -14 || y >= 14
        ? -1
        : floor((x + 14) * k) + floor((y + 14) * k) * res,
    get pressing() {
      return clamp(energy)
    },
    get hover() {
      return motion
    },
  }
}
export function murmuration() {
  const rnd = random(1701),
    field = disturbances()
  const radius = array(),
    altitude = array(),
    theta = array(),
    pace = array(),
    temper = array(),
    phase = array(count * 4)
  const x = array(),
    y = array(),
    z = array(),
    ux = array(),
    uy = array(),
    uz = array(),
    jx = array(),
    jy = array(),
    jz = array()
  const vx = array(),
    vy = array(),
    vz = array(),
    alarm = array(),
    response = array(),
    tilt = array(),
    swing = array()
  const dx = array(),
    dy = array(),
    dz = array(),
    alert = array(),
    breakaway = array()
  const previous = array(count * 4),
    current = array(count * 4),
    oldHeading = array(count * 4),
    heading = array(count * 4)
  const orientation = array(count * 4),
    position = array(count * 4)
  const head = new Int16Array(side * layer),
    next = new Int16Array(count)
  let elapsed = 0,
    acc = 0,
    wake = 0,
    ticks = 0
  for (let i = 0; i < count; i++) {
    // Stable distribution inside a rolling ellipsoid. Neighbouring flight
    // lanes have related but slightly different sweep rates and depths.
    const r = 9.14 * Math.pow(rnd(), 0.27)
    const lat = 2 * rnd() - 1
    radius[i] = r * sqrt(1 - lat * lat)
    altitude[i] = r * lat
    theta[i] = rnd() * tau
    pace[i] = 0.491 + 0.083 * cos(lat * 4.67) + 0.059 * rnd()
    temper[i] = rnd()
    phase.set([rnd() * tau, 17 + 12 * rnd(), rnd(), rnd()], i * 4)
  }
  let ox = 0,
    oy = 0,
    oz = 0
  const key = (x, y, z) =>
    clamp(floor(x / cell + ox) + 16, 1, 30) +
    side * clamp(floor(y / cell + oy) + 16, 1, 30) +
    layer * clamp(floor(z / cell + oz) + 16, 1, 30)
  function paths(t) {
    const bank = 0.294 + 0.22 * sin(0.6 * t),
      ca = cos(bank),
      sa = sin(bank),
      pitch = 0.25 * sin(0.78 * t)
    const cb = cos(pitch),
      sb = sin(pitch)
    for (let i = 0; i < count; i++) {
      const a = theta[i] + t * pace[i],
        b = altitude[i],
        angle = a + 0.082 * sin(t * 1.38 + b * 0.56)
      const tx = radius[i] * sin(angle),
        depth = radius[i] * cos(angle)
      const ty = b * cb - depth * sb,
        tz = depth * cb + b * sb
      const u =
        ca * tx - sa * ty + 0.21 * sin(ty * 0.8 + t * 1.86) + 0.142 * sin(t * 1.68 + theta[i] * 7)
      const v =
        sa * tx +
        ca * ty +
        0.265 * sin(tx * 0.83 - 0.9 * t + tz * 0.41) +
        0.092 * cos(2.46 * t + i * 2.54)
      const w = 0.796 * tz + 0.134 * sin(b + tx * 0.83 - t * 1.63)
      ux[i] = (u - x[i]) / step
      uy[i] = (v - y[i]) / step
      uz[i] = (w - z[i]) / step
      x[i] = u
      y[i] = v
      z[i] = w
    }
  }
  function steer(eye) {
    const cameraZ = eye ? eye.z + 12 : 55
    const slopeX = eye ? eye.x / cameraZ : 0
    const slopeY = eye ? (eye.y - 2.5) / cameraZ : 0
    const pulses = field.pulses
    const time = field.time
    // Neighbours exchange alarm and velocity through a 3-D linked cell
    // grid. A small separation term keeps the banks from collapsing.
    // Shift the cell lattice each step so that neighbours can communicate
    // across every boundary. Check the actual distances inside each cell.
    ox = (ticks * 0.618033989) % 1
    oy = (ticks * 0.41421356) % 1
    oz = (ticks * 0.2297) % 1
    head.fill(-1)
    for (let i = 0; i < count; i++) {
      const id = key(x[i] + jx[i], y[i] + jy[i], z[i] + jz[i])
      next[i] = head[id]
      head[id] = i
    }
    const { power, ax, ay, drift } = field
    for (let i = 0; i < count; i++) {
      const X = x[i] + jx[i],
        Y = y[i] + jy[i],
        Z = z[i] + jz[i]
      const id = key(X, Y, Z)
      let sum = 0,
        rx = 0,
        ry = 0,
        rz = 0,
        cx = 0,
        cy = 0,
        cz = 0,
        stim = 0
      for (let j = head[id]; j !== -1; j = next[j]) {
        if (i === j) continue
        const xx = X - x[j] - jx[j],
          yy = Y - y[j] - jy[j],
          zz = Z - z[j] - jz[j]
        const d2 = xx * xx + yy * yy + zz * zz
        if (d2 >= 2.96) continue
        const f = 1 - d2 / 2.96
        const q = d2 < 0.29 ? -min(20, 0.77 / (d2 + 0.005) - 2.5) : 0.31 * f
        rx += xx * q
        ry += yy * q
        rz += zz * q
        cx += vx[j] * f
        cy += vy[j] * f
        cz += vz[j] * f
        stim = max(stim, alarm[j] * (0.91 - 0.29 * d2))
        sum += f
      }
      // Reproject to the input plane at the actual camera azimuth. A
      // little variation with depth prevents a ruler-straight opening.
      const scale = (55 - Z) / 55
      const proj = 1 / (1 - Z / cameraZ)
      const cx0 = (X * scale - Z * slopeX) * proj
      const cy0 = ((Y + 9.41) * scale - Z * slopeY) * proj - 9.41
      const ripple = 0.54 * sin(Z * 0.778 + X * 0.191 + 0.48 * Y + elapsed * 2.8)
      const q = field.index(
        cx0 + ripple,
        cy0 + (0.23 * Z + 0.39 * X - 0.16 * Y) * 0.116 + ripple * 0.71,
      )
      const contact = q >= 0 ? power[q] : 0
      let hazard = max(contact, stim, alarm[i] * 0.905)
      let peel = breakaway[i] * 0.946
      alert[i] = hazard
      const flocking = clamp(hazard * 5 + 0.06 * (abs(vx[i]) + abs(vy[i]) + abs(vz[i])))
      const share = 7.5 / max(1, sum)
      let fx = share * (cx - vx[i] * sum) - rx * 1.38 * flocking,
        fy = share * (cy - vy[i] * sum) - ry * 1.38 * flocking,
        fz = share * (cz - vz[i] * sum) - rz * 1.38 * flocking
      if (contact > 0.0001) {
        // Birds bank around the advancing front in small columns. Opposite
        // sides of the flock turn differently instead of inflating a circle.
        const sideway = 0.58 * sin(0.48 * Z + 0.24 * X + elapsed * 1.96) + 0.19
        const fast =
          contact * (54 + 61 * temper[i]) * (1.19 - drift[q] * 0.418) * (0.99 + 0.66 * ripple)
        const lead = drift[q] * 0.26
        fx += fast * (ax[q] - ay[q] * sideway + lead * clamp(ux[i] * 0.25, -1, 1))
        fy += fast * (ay[q] + ax[q] * sideway + 0.138 + lead * clamp(uy[i] * 0.31, -1, 1))
        fz += fast * 0.305 * sin(0.72 * Y + 0.61 * X + Z * 0.75)
      }
      // Propagating startle. A brief wingbeat goes through each passing
      // column. Different depths bank in different directions as it passes.
      for (let k = 0; k < pulses.length; k++) {
        const w = pulses[k]
        const u = cx0 - w.x,
          v = cy0 - w.y
        const r = sqrt(0.17 + u * u + v * v)
        const age = time - w.t - r * 0.055 + 0.052 * ripple
        if (age < 0 || age > 0.438) continue
        const rush = smooth(0, 0.085, age) * (1 - smooth(0.166, 0.438, age))
        const bend = sin(0.476 * X + 0.621 * Y + 0.354 * Z + 0.89 * w.t)
        const plume = 0.5 + 0.5 * cos(0.793 * X - 0.51 * Y + 0.12 * Z + 0.98 * w.t)
        const arc = cos(4.61 * Math.atan2(v, u) + 0.25 * Z + 0.84 * w.t)
        const lane = smooth(0.04, 0.97, arc) * smooth(4.2, 8.5, r) * smooth(-6.5, -2.2, Y)
        peel = max(peel, lane * rush)
        const burst =
          rush * smooth(0.85, 3.89, r) * (6.5 + plume * plume * 27 + 7.6 * bend + lane * 44)
        const push = burst / r
        fx += push * (u * 0.82 - v * (bend * 0.99 + 0.41))
        fy += push * (v * 0.59 + u * (bend * 0.83 + 0.48)) + rush * (3.6 + 6 * lane)
        fz += burst * 0.51 * bend
        hazard = max(hazard, rush * 0.8)
        alert[i] = hazard
      }
      // Peel an outer rank into an arc. Its turning inertia outlasts the
      // first impulse, carrying the birds past each other as they rejoin.
      breakaway[i] = peel
      fx -= peel * vy[i] * 3.65
      fy += peel * vx[i] * 3.65
      const startle = clamp(hazard * 1.72 + peel)
      const home = 14 - 8.3 * startle - 3.47 * peel,
        drag = 6.16 - 3.47 * startle - 1.63 * peel
      dx[i] = fx - jx[i] * home - vx[i] * drag
      dy[i] = fy - jy[i] * home - vy[i] * drag
      dz[i] = fz - jz[i] * home - vz[i] * drag
    }
    for (let i = 0; i < count; i++) {
      const U = vx[i] + dx[i] * step,
        V = vy[i] + dy[i] * step,
        W = vz[i] + dz[i] * step
      const cap = 9.8 + temper[i] * 5.9 + breakaway[i] * 4.1,
        scale = cap / sqrt(max(cap * cap, U * U + V * V + W * W))
      jx[i] += step * (vx[i] = U * scale)
      jy[i] += step * (vy[i] = V * scale)
      jz[i] += step * (vz[i] = W * scale)
      alarm[i] = alert[i]
    }
  }
  function write(initial = false) {
    for (let i = 0; i < count; i++) {
      const j = i * 4
      const forward = ux[i] + vx[i],
        rise = uy[i] + vy[i],
        depth = uz[i] + vz[i]
      const strain = clamp(alarm[i] + 0.062 * (abs(vx[i]) + abs(vy[i])))
      response[i] += 0.32 * (strain - response[i])
      swing[i] += step * response[i] * 6.71
      const turning = clamp(0.016 * (dy[i] * forward - dx[i] * rise), -1, 1)
      tilt[i] += 0.219 * (turning - tilt[i])
      current[j] = x[i] + jx[i]
      current[j + 1] = y[i] + jy[i]
      current[j + 2] = z[i] + jz[i]
      current[j + 3] = response[i]
      const gain = initial ? 1 : 0.41
      heading[j] += gain * (forward - heading[j])
      heading[j + 1] += gain * (rise - heading[j + 1])
      heading[j + 2] += gain * (depth - heading[j + 2])
      heading[j + 3] = tilt[i]
    }
  }
  let playback = null
  function reset(now = 0) {
    playback = null
    elapsed = now
    acc = 0
    wake = 0
    ticks = 0
    field.reset()
    for (const a of [jx, jy, jz, vx, vy, vz, dx, dy, dz, alarm, breakaway, tilt, swing, response])
      a.fill(0)
    paths(now - step)
    paths(now)
    write(true)
    previous.set(current)
    oldHeading.set(heading)
    position.set(current)
    orientation.set(heading)
  }
  reset()
  function advance(dt, s) {
    // Absolute camera clock for the edit gives matching loop endpoints.
    // Interactive time steps are independent of the monitor refresh rate.
    // Scrubbing, native 60 fps capture and variable refresh playback
    // all visit the exact same timed strokes at the physics tick rate.
    const replay = s.movie != null && s.movie < irisCut
    if (replay) {
      if (playback === null || playback > s.movie) reset()
      dt = s.movie - (playback ?? 0)
      playback = s.movie
    } else if (s.movie != null) {
      if (playback !== null) reset()
      const t = s.clock
      paths(t - step)
      paths(t)
      write(true)
      position.set(current)
      orientation.set(heading)
      return
    }
    acc += dt
    while (acc + 1e-9 >= step) {
      acc -= step
      elapsed += step
      ticks++
      previous.set(current)
      oldHeading.set(heading)
      paths(elapsed)
      if (replay && elapsed < release + step) {
        const cursor = pointer(elapsed)
        if (elapsed >= release) field.release()
        else if (elapsed >= 0.02)
          field.add(cursor.x, cursor.y, elapsed >= press && elapsed - step < press, !cursor.active)
      }
      field.advance()
      if (field.pressing + field.hover > 0.002) wake = 3.45
      if (wake > 0) {
        steer(replay ? null : s.eye)
        wake -= step
        if (wake <= 0)
          for (const a of [jx, jy, jz, vx, vy, vz, dx, dy, dz, alarm, breakaway, tilt, response])
            a.fill(0)
      }
      write()
    }
    const f = clamp(acc / step)
    for (let j = 0; j < position.length; j++) {
      position[j] = previous[j] + (current[j] - previous[j]) * f
      orientation[j] = oldHeading[j] + (heading[j] - oldHeading[j]) * f
    }
  }
  return {
    phase,
    position,
    direction: orientation,
    swing,
    advance,
    reset,
    stroke: field.add,
    release: field.release,
    get hover() {
      return field.hover
    },
    get energy() {
      return field.pressing
    },
    get ticks() {
      return ticks
    },
  }
}
