// Both performances use the same instruments, clock cues and stereo space.
// The only stored sounds are noise and the tail of an imagined stone enclosure.
const sat = (x) => Math.max(0, Math.min(1, x || 0))
const signed = (x) => Math.max(-1, Math.min(1, x || 0))
const hz = (key) => 440 * 2 ** ((key - 69) / 12)
function rise(x, a, b) {
  const f = sat((x - a) / (b - a))
  return f * f * (3 - 2 * f)
}

function noise(rate, length, channels, seed, tail = false) {
  const b = new AudioBuffer({
    sampleRate: rate,
    length: Math.floor(length * rate),
    numberOfChannels: channels,
  })
  for (let c = 0; c < channels; c++) {
    const pcm = b.getChannelData(c)
    let low = 0
    for (let i = 0; i < pcm.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const n = seed / 2147483648 - 1
      low += 0.27 * (n - low)
      pcm[i] = tail ? low * (1 - i / pcm.length) ** 5 * rise(i / rate, 0.023, 0.051) : n
    }
  }
  return b
}

// The eye cut. Times are in seconds, on the same clock as the camera.
// The opening hush spans the loop seam. A thin right-to-left whisper turns
// around at the press, then the warmth of the low D grows behind the birds.
const cues = [
  [0.464, 'wing', 0.72, 0.25, 0.576, -0.39],
  [1.05, 'press', -0.34, 1],
  [1.093, 'wing', -0.55, 0.8, 0.854, 0.61],
  [1.161, 'ring', 38, 0.238, 2.68, 0],
  [1.278, 'ring', 69, 0.055, 2.82, -0.31],
  [1.54, 'ring', 76, 0.039, 2.18, 0.35],
  [1.597, 'wing', -0.93, 0.74, 0.792, 0.92],
  [1.946, 'press', 0.29, 0.53],
  [2.026, 'wing', -0.78, 0.88, 0.97, 0.93],
  [2.324, 'ring', 62, 0.082, 2.49, 0.17],
  [2.675, 'wing', 0.75, 0.49, 0.975, -0.83],
  [2.913, 'ring', 65, 0.071, 1.83, -0.34],
  // Shorten the spaces between passes as the lens climbs into the flock.
  [3.209, 'wing', -0.89, 0.65, 0.796, 0.67],
  [3.374, 'ring', 69, 0.061, 1.32, 0.41],
  [3.526, 'wing', 0.96, 0.72, 0.611, -0.61],
  [3.74, 'ring', 76, 0.052, 0.87, 0.27],
  [3.803, 'wing', -0.75, 0.88, 0.474, 0.95],
  [3.976, 'wing', 0.76, 0.73, 0.32, -0.47],
  [4.35, 'iris'],
  // The octave below the glass comes into focus as the head emerges.
  [5.226, 'ring', 62, 0.076, 2.76, -0.24],
  [5.705, 'ring', 69, 0.061, 2.46, 0.28],
  [5.947, 'wing', 0.51, 0.32, 0.94, -0.44],
  [6.185, 'ring', 74, 0.046, 2.04, -0.37],
  [6.324, 'wing', -0.64, 0.84, 1.03, 0.29],
  [6.833, 'wing', -0.11, 0.58, 0.69, 0.61],
  [7.11, 'ring', 88, 0.038, 1.94, 0.49],
  [7.85, 'ring', 57, 0.099, 4.3, -0.28],
  [8.11, 'ring', 72, 0.067, 3.8, 0.32],
  [8.38, 'wing', -0.61, 0.53, 0.68, 0.31],
  [8.46, 'ring', 79, 0.042, 3.8, -0.44],
  [9.01, 'wing', -0.71, 0.37, 1.24, 0.87],
  [10.02, 'ring', 38, 0.224, 3.4, 0],
  [10.108, 'ring', 69, 0.082, 4.0, 0.28],
  [10.73, 'wing', 0.91, 0.74, 1.02, -0.96],
  [11.55, 'wing', -0.52, 0.56, 0.73, 0.81],
  [11.81, 'ring', 64, 0.065, 3.0, -0.35],
  [12.72, 'wing', 0.83, 0.31, 1.11, -0.42],
  [13.04, 'ring', 62, 0.048, 2.3, 0.09],
]

class Basin {
  constructor(ctx, output) {
    this.ctx = ctx
    // Give the two foreground sounds their own short acoustic space. They
    // remain audible while the much longer outdoor reverb falls silent.
    this.near = this.gain(output, 1)
    const room = ctx.createConvolver()
    room.buffer = noise(ctx.sampleRate, 1.24, 2, 37710, true)
    this.near.connect(room)
    room.connect(this.gain(output, 0.315))
    this.master = this.gain(output, 0)
    this.mix = this.gain(this.master, 0.85)
    const hall = ctx.createConvolver()
    hall.buffer = noise(ctx.sampleRate, 2.8, 2, 14908, true)
    this.mix.connect(hall)
    hall.connect(this.gain(this.master, 0.54))

    this.air = noise(24000, 4.17, 1, 7701)
    // The two edges of the basin receive slightly out-of-phase waves.
    this.waves = [-1, 1].map((side, i) => {
      const vol = this.gain(this.stereo(this.mix, side * 0.76), 0)
      const top = this.filter(vol, 'lowpass', 810, -3)
      const bass = this.filter(top, 'highpass', 63, -2)
      const source = ctx.createBufferSource()
      source.buffer = this.air
      source.loop = true
      source.playbackRate.value = 1 + side * 0.0572
      source.connect(bass)
      source.start(0, 0.43 + i)
      return { vol, top, side }
    })

    // Two players per string, at slightly different pitches. Upper
    // partials emerge progressively as the disc opens.
    this.tone = this.filter(this.mix, 'lowpass', 780, -3)
    const harmonics = [0, 1, 0.44, 0.34, 0.21, 0.12, 0.09, 0.069, 0.066, 0.037, 0.022, 0.027, 0.018]
    const bow = ctx.createPeriodicWave(
      harmonics.map(() => 0),
      harmonics,
    )
    this.strings = [38, 45, 50, 53, 57, 60, 64, 65, 67, 70].map((note, i) => {
      const vol = this.gain(this.tone, 0)
      for (const side of [-1, 1]) {
        const osc = ctx.createOscillator()
        osc.setPeriodicWave(bow)
        osc.frequency.value = hz(note)
        osc.detune.value = side * (3.72 + 1.37 * Math.cos(i))
        osc.connect(this.stereo(vol, side * (i ? 0.65 : 0.25)))
        osc.start(0.017 * (i + 1) + side * 0.0064)
      }
      return vol.gain
    })
    this.lastControl = this.lastWing = this.lastRing = this.hush = -100
    this.counter = 0
    this.prevT = null
  }

  gain(output, v) {
    const g = this.ctx.createGain()
    g.gain.value = v
    g.connect(output)
    return g
  }

  stereo(output, v) {
    const p = this.ctx.createStereoPanner()
    p.pan.value = signed(v)
    p.connect(output)
    return p
  }

  filter(output, type, freq, Q) {
    const node = this.ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = freq
    node.Q.value = Q
    node.connect(output)
    return node
  }

  // A struck object, with each mode decaying independently. A soft noise
  // transient makes the cursor sound like a small mechanical switch.
  strike(at, pan, amp, attack, modes, tap) {
    const out = this.stereo(this.near, pan)
    for (const [freq, weight, decay] of modes) {
      const osc = this.ctx.createOscillator()
      const g = this.gain(out, 0)
      osc.frequency.value = freq
      osc.connect(g)
      const end = at + attack + decay
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(amp * weight, at + attack)
      g.gain.exponentialRampToValueAtTime(amp * weight * 0.0005, end)
      g.gain.linearRampToValueAtTime(0, end + 0.004)
      osc.start(at)
      osc.stop(end + 0.004)
    }
    const src = this.ctx.createBufferSource()
    const g = this.gain(out, 0)
    src.buffer = this.air
    src.connect(this.filter(g, 'bandpass', 1920, 0.73))
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(tap, at + 0.00085)
    g.gain.exponentialRampToValueAtTime(0.00001, at + 0.03)
    src.start(at, 0.76)
    src.stop(at + 0.03)
  }

  press(at, pan, strength) {
    this.strike(
      at,
      pan,
      0.078 * strength,
      0.0008,
      [
        [683, 1, 0.032],
        [1561, 0.47, 0.022],
        [2620, 0.22, 0.016],
      ],
      0.125 * strength,
    )
    this.strike(
      at + 0.012,
      pan,
      0.063 * strength,
      0.0014,
      [
        [321, 1, 0.058],
        [973, 0.45, 0.031],
      ],
      0.046 * strength,
    )
  }

  iris(at) {
    // A paired glass fundamental in D with a faintly beating overtone.
    // Keep it narrow and close after the approach opens into full stereo.
    const d = hz(74)
    this.strike(
      at,
      -0.045,
      0.092,
      0.0032,
      [
        [d, 1, 2.24],
        [2.013 * d, 0.29, 1.33],
        [3.265 * d, 0.21, 0.82],
        [4.894 * d, 0.065, 0.47],
        [6.027 * d, 0.026, 0.28],
      ],
      0.027,
    )
    this.strike(
      at + 0.004,
      0.107,
      0.053,
      0.012,
      [
        [0.5 * d, 1, 1.49],
        [1.501 * d, 0.39, 2.76],
        [2.008 * d, 0.21, 1.68],
      ],
      0.009,
    )
  }

  ring(at, key, amp, len, pan) {
    // Inharmonic overtones bloom and decay faster than the fundamental.
    const out = this.stereo(this.mix, pan)
    for (const [ratio, weight, decay] of [
      [1, 1, 1],
      [2.002, 0.42, 0.67],
      [3.01, 0.19, 0.55],
      [4.92, 0.063, 0.38],
    ]) {
      const g = this.gain(out, 0)
      const osc = this.ctx.createOscillator()
      const f = hz(key) * ratio
      const end = at + len * decay
      const bass = key < 45
      osc.frequency.setValueAtTime(f * (bass ? 1.85 : 1.003), at)
      osc.frequency.exponentialRampToValueAtTime(f, at + (bass ? 0.105 : 0.18))
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(amp * weight, at + (bass ? 0.028 : 0.052))
      g.gain.exponentialRampToValueAtTime(amp * weight * 0.002, end - 0.023)
      g.gain.linearRampToValueAtTime(0, end)
      osc.connect(g)
      osc.start(at)
      osc.stop(end)
    }
  }

  wing(at, start, amp, len, end) {
    const p = this.stereo(this.mix, start)
    p.pan.setValueAtTime(start, at)
    p.pan.linearRampToValueAtTime(signed(end), at + len)
    const src = this.ctx.createBufferSource()
    src.buffer = this.air
    src.loop = true
    // Air displaced by the body, then individual strokes and feather rustle.
    for (const [freq, vol, q] of [
      [215, 0.65, 0.92],
      [1120, 0.27, 1.05],
      [3430, 0.089, 1.8],
    ]) {
      const g = this.gain(p, 0)
      const band = this.filter(g, 'bandpass', freq, q)
      band.frequency.setValueAtTime(freq * 0.69, at)
      band.frequency.exponentialRampToValueAtTime(freq * 1.27, at + len * 0.39)
      band.frequency.exponentialRampToValueAtTime(freq * 0.54, at + len)
      src.connect(band)
      const values = new Float32Array(128)
      for (let i = 0; i < values.length; i++) {
        const u = i / (values.length - 1)
        const beat = 0.5 + 0.5 * Math.cos((u - 0.46) * len * (33 + 5 * amp) + freq * 0.00017)
        const flutter = freq < 300 ? 0.74 + 0.26 * beat : 0.14 + 0.86 * beat ** 3
        values[i] = Math.sin(Math.PI * u) ** 1.8 * flutter * amp * vol
      }
      g.gain.setValueCurveAtTime(values, at, len)
    }
    src.start(at, 0.21 + ((at * 3.4852) % 2.41))
    src.stop(at + len)
  }

  tick(now, open, pan, weather, t, dt = 1 / 60) {
    let level = 1,
      bank = 0,
      silver = 0
    const film = Number.isFinite(t)
    if (film) {
      if (this.prevT == null || t < this.prevT) this.cue = 0
      while (this.cue < cues.length && cues[this.cue][0] <= t + 0.021) {
        const [time, type, ...args] = cues[this.cue++]
        if (time > t - 0.12) this[type](now + Math.max(0, time - t), ...args)
      }
      open =
        (rise(t, 1.1, 1.94) * (1 - rise(t, 4.15, 4.38)) + rise(t, 4.71, 6.93)) *
        (1 - rise(t, 11.7, 14.36))
      bank = rise(t, 2.15, 3.52) * (1 - rise(t, 4.24, 4.85))
      silver = rise(t, 4.39, 5.7) * (1 - rise(t, 9.5, 10.5))
      weather = silver * 0.88
      // 100 ms of negative space before the eye. Dampen even the reverb
      // send, then bring the water and strings back with the expanding view.
      const approach = rise(t, 0.46, 0.67) * (0.29 + 0.69 * rise(t, 1.064, 1.41))
      const silence = 1 - rise(t, 4.052, 4.245)
      const returnFlight = 0.23 * rise(t, 4.54, 5.32) + 0.77 * rise(t, 5.16, 6.76)
      level =
        (approach * silence + returnFlight) * (1 - rise(t, 13.35, 14.44)) * (1 - 0.32 * silver)
    } else {
      if (this.prevT != null || this.open == null) {
        this.pan = pan
        this.open = open
        this.lastWing = this.lastRing = this.hush = -100
      }
      if (open < 0.012 && this.open >= 0.012) this.hush = now
      if (open > 0.035) this.hush = -100
      level = (0.43 + 0.57 * Math.sqrt(open)) * rise(now - this.hush, 0.32, 1.86)
      const swept = Math.abs(this.pan - pan) * open
      const speed = sat(((open - this.open) * 0.25 + swept * 0.1) / Math.max(0.004, dt))
      if (speed > 0.095 && now - this.lastWing > 0.265) {
        this.wing(
          now,
          signed(2 * this.pan - pan - 0.21),
          0.39 + 0.52 * speed,
          0.35 + 0.25 * speed,
          signed(pan + 0.27),
        )
        this.lastWing = now
        if (now - this.lastRing > 1.18) {
          const notes = [62, 69, 64, 65, 57, 60]
          this.ring(now, notes[this.counter++ % notes.length], 0.072 * speed, 3.1, pan * 0.7)
          this.lastRing = now
        }
      }
      silver = weather * 0.68
    }
    this.open = open
    this.pan = pan
    this.prevT = film ? t : null
    if (now - this.lastControl < 0.024) return
    this.lastControl = now
    const s = film ? t : now
    this.master.gain.setTargetAtTime(level, now, film ? 0.013 : 0.055)
    const light = 0.14 + 0.86 * Math.sqrt(open)
    const color = 1 - weather * 0.6
    // The two breaking waves share the acceleration of the camera but
    // retain their different phases. Open their filters into the climb.
    const rush = film ? rise(t, 1.73, 4.19) ** 2 * (1 - rise(t, 4.2, 4.34)) : 0
    this.tone.frequency.setTargetAtTime(310 + light * color * 1470 + 1620 * rush, now, 0.12)
    for (const { vol, top, side } of this.waves) {
      const swell =
        0.68 + 0.23 * Math.sin(s * 1.03 + side * 0.56) + 0.09 * Math.sin(s * 1.74 - side * 2.5)
      vol.gain.setTargetAtTime(
        (0.122 + 0.096 * light + 0.063 * weather + 0.269 * rush) * (swell + 0.24 * rush),
        now,
        0.106,
      )
      top.frequency.setTargetAtTime(
        410 + color * (520 + light * 1120) * swell + 2630 * rush,
        now,
        0.146,
      )
    }
    const warm = 1 - silver
    const weights = [
      0.13 - 0.057 * silver,
      0.082,
      0.067,
      0.057 * warm,
      0.046,
      0.041 * silver,
      0.038 * (1 - bank),
      0.034 * bank,
      0.024 * silver,
      0.02 * bank,
    ]
    this.strings.forEach((g, i) => {
      const swell = 0.86 + 0.14 * Math.sin(s * (0.81 + i * 0.053) + i * 1.47)
      g.setTargetAtTime(weights[i] * swell * (i < 3 ? 0.72 + 0.28 * light : light), now, 0.19)
    })
  }
}

export class Sound {
  constructor() {
    this.on = false
  }

  set(on) {
    if (on && !this.ctx) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) return false
      this.ctx = new Context()
      this.out = this.ctx.createGain()
      this.out.gain.value = 0
      this.out.connect(this.ctx.destination)
      this.basin = new Basin(this.ctx, this.out)
    }
    this.on = !!on
    if (this.ctx) {
      clearTimeout(this.sleep)
      if (on) this.ctx.resume()
      else this.sleep = setTimeout(() => this.ctx.suspend(), 220)
      this.out.gain.setTargetAtTime(on ? 0.94 : 0, this.ctx.currentTime, 0.022)
    }
    return this.on
  }

  update(dt, open, pan, weather, reelTime) {
    if (this.on)
      this.basin.tick(this.ctx.currentTime, sat(open), signed(pan), sat(weather), reelTime, dt)
  }
}

// Render at fixed time steps. This stays in sync even if capturing a frame
// takes much longer than a display refresh.
export async function track() {
  const rate = 48000
  const count = 15 * rate
  const ctx = new OfflineAudioContext(2, count, rate)
  const basin = new Basin(ctx, ctx.destination)
  for (let i = 0; i < 900; i++) basin.tick(i / 60, 0, 0, 0, i / 60)
  const audio = await ctx.startRendering()
  const pcm = [audio.getChannelData(0), audio.getChannelData(1)]
  const bytes = new Uint8Array(44 + count * 4)
  const data = new DataView(bytes.buffer)
  function label(offset, str) {
    for (let i = 0; i < str.length; i++) bytes[offset + i] = str.charCodeAt(i)
  }
  label(0, 'RIFF')
  data.setUint32(4, bytes.length - 8, true)
  label(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 2, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 4, true)
  data.setUint16(32, 4, true)
  data.setUint16(34, 16, true)
  label(36, 'data')
  data.setUint32(40, count * 4, true)
  let peak = 0.001
  for (const channel of pcm) for (const v of channel) peak = Math.max(peak, Math.abs(v))
  const scale = (32767 * 0.855) / peak
  for (let i = 0; i < count; i++) {
    for (let ch = 0; ch < 2; ch++)
      data.setInt16(44 + 4 * i + 2 * ch, Math.round(pcm[ch][i] * scale), true)
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(binary)
}
