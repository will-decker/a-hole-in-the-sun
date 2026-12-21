// Plan of the two retaining banks. Each station is [distance from the
// centreline, z, wall height, cap rise, optional stair run, layout]. Heights change at
// construction joints. The ends flare around the orbit and reach the shore.
const west = [
  [43, -112, 1.62, 0],
  [34, -92, 2.15, 0.36],
  [32, -76, 2.01, 0],
  [27, -62, 3.12, 0.28, 3.5],
  [27, -49, 2.32, 0],
  [28, -37, 3.81, 0.55],
  [25.6, -25.4, 3.16, 0.21, 4.2],
  [25.6, -17.6, 4.02, 0.19],
  [25.3, -5.6, 5.36, 0.27, 0, 'ring'],
  [24.36, 10.4, 5.84, 1.03, 4.6, 'terraced'],
  [25.6, 19.8, 6.72, 0.92],
  [32.2, 27, 5.61, 0.52, 3.38, 'turn'],
  [44.8, 35, 7.25, 0.84],
  [56.5, 38, 5.22, 0.72, 6.2, 'turn'],
  [68, 46, 3.84, 0.28],
  [81, 55, 3.27, 0.61],
  [90, 68, 2.38, 0.31],
  [96, 80],
]
const east = [
  [49, -111, 1.87, 0],
  [38, -88, 2.38, 0.24],
  [32, -72, 2.77, 0.51, 4.4],
  [31, -58, 2.1, 0],
  [27.5, -46, 3.62, 0.4],
  [27.5, -31, 2.89, 0.22, 5.2, 'terraced'],
  [25.6, -20, 4.26, 0.57],
  [25.25, -12.3, 3.58, 0.26, 4.6],
  [24.36, -5.6, 5.29, 0.56, 0, 'ring'],
  [24.36, 10.4, 6.35, 0.61],
  [25.4, 18.1, 5.83, 0.5, 3.7, 'turn'],
  [32.1, 26, 6.62, 1.21],
  [43, 34, 5.15, 0.73, 5.5],
  [53.8, 36, 6.57, 1.26],
  [66.5, 43, 5.61, 0.65],
  [76, 57, 3.72, 0.53, 4.3],
  [91, 64, 2.15, 0.25],
  [96, 80],
]

export const banks = [west, east]

// The front landing has two flights sharing the same tread elevations.
// Build its stepped corner from courses of beveled causeway stone.
function ringLanding(k, courses) {
  function slab(x0, x1, z0, z1, top, height) {
    courses.push([
      (k * (x0 + x1)) / 2,
      top,
      (z0 + z1) / 2,
      0,
      0,
      (x1 - x0) / 1.85,
      height / 0.48,
      (z1 - z0) / 2,
    ])
  }
  const cheek = 24.06
  for (let i = 0; i < 10; i++) {
    const top = 0.19 + i * 0.255
    const shoulder = 21.77 + i * 0.236
    const back = i < 6 ? 0.24 + i * 0.19 : 2.14 + (i - 6) * 0.62
    if (i < 6) slab(16.93 + i * 0.59, shoulder, back, 2.04 - i * 0.096, top, 0.255)
    slab(shoulder, cheek, back, 4.43, top, 0.255)
  }
  slab(cheek, 25.75, 3.97, 8.15, 2.74, 2.88)
  slab(cheek, 25.42, -0.72, 4, 2.74, 2.98)
}

export function terraces(batch) {
  const walls = [],
    courses = [],
    shoes = [],
    blocks = [],
    flights = [],
    posts = []
  // Exposed low shoes along the causeway and its head. The deck stands
  // proud of these wet courses at every viewpoint, including end-on.
  for (let j = 0; j < 3; j++) {
    shoes.push([(j - 1) * 1.94, 0.172, -0.3, 0, 0, 1.045, 0.87, 0.33])
  }
  for (const k of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      shoes.push([k * 2.746, 0.125, 3 + j * 6, 0, 0, 0.162, 0.83, 2.992])
    }
  }
  for (const k of [-1, 1]) {
    ringLanding(k, courses)
    const bank = k < 0 ? west : east
    for (let i = 0; i < bank.length - 1; i++) {
      const [x, z, height, rise, run = 0, layout] = bank[i]
      const [x1, z1] = bank[i + 1]
      const len = Math.hypot(x1 - x, z1 - z)
      const dx = (x1 - x) / len,
        dz = (z1 - z) / len
      const facing = Math.atan2(-k * dz, dx)
      // u runs along this bay, v runs away from the water. Every casting
      // uses the same local frame, including those on the angled returns.
      function place(list, u, v, y, sx, sy, sz, turn = 0) {
        list.push([k * (x + dx * u + dz * v), y, z + dz * u - dx * v, facing + turn, 0, sx, sy, sz])
      }
      function block(start, end, face, back, bottom, top) {
        place(
          blocks,
          (start + end) / 2,
          (face + back) / 2,
          top,
          (end - start) / 1.85,
          (top - bottom) / 0.48,
          (back - face) / 2,
        )
      }
      // Cuts go through the full thickness of a bay. The low stair either
      // continues through the parapet or turns parallel to the water.
      const crown = height + rise
      const front = layout === 'ring'
      const skirt = Math.min(1.1, height * 0.17)
      const depth = 1.15 + 0.14 * ((i + k) % 3)
      const rear = depth + 4.5
      const turn = layout === 'turn'
      const entry = run && !turn
      const porch = height > 4.8 && entry
      const axis = len * ((i + k) % 2 ? 0.385 : 0.626)
      const width = Math.min(len * 0.39, porch ? 3.54 : 4.27)
      const a = axis - width / 2,
        b = axis + width / 2
      const landing = Math.min(height - 0.86, run * 0.414)
      const setback = turn ? 2.08 : 1.38

      function wall(u0, u1) {
        const span = u1 - u0
        const left = u0 === 0,
          right = u1 === len
        if (span >= 5.4) {
          place(walls, (u0 + u1) / 2, 0, -0.24, span / 8, (height + 0.24) / 7.5, depth)
        } else {
          // A solid return cheek where a full ten-flute panel would pinch.
          block(u0, u1, 0.25, depth + 0.24, -0.26, height)
          const ribs = Math.max(1, Math.round(span / 1.19))
          for (let j = 0; j < ribs; j++) {
            const t = u0 + (span * (j + 0.5)) / ribs
            block(t - 0.118, t + 0.118, -0.12, 0.34, -0.26, height)
          }
        }
        block(u0 - (left ? 0.72 : 0), u1 + (right ? 0.74 : 0), depth, rear, -0.44, height - 0.13)
        block(
          u0 - (left ? 0.11 : 0),
          u1 + (right ? 0.11 : 0),
          -0.1,
          1.97,
          height - 0.12,
          height + 0.043,
        )
        block(u0 - (left ? 0.2 : 0), u1 + (right ? 0.13 : 0), -0.31, 0.87, -0.29, skirt)
        // Small changes to the height, length and setback of each course
        // keep the skyline irregular while the panel joints stay plumb.
        if (rise) {
          const joint = u0 + span * (k < 0 ? 0.51 : 0.66)
          const high = front ? (k < 0 ? 0.68 : 0.71) : i % 3 === 0 ? 0.31 : -0.13
          const offset = i % 3 === 1 ? 0.94 : 0.48
          if (span > 6.2) {
            block(u0 + 0.06, joint, offset, 1.7, height, crown)
            block(joint + 0.018, u1 - 0.08, offset - 0.26, 1.7, height, crown + high)
          } else {
            block(u0 + 0.035, u1 - 0.035, offset, 1.7, height, crown + (left ? high : 0))
          }
        }
        // Paving on the bank, with open joints above the retaining mass.
        if (height > 2.7) {
          const pavers = Math.ceil(span / 4.8)
          for (let j = 0; j < pavers; j++) {
            block(
              u0 + (j * span) / pavers + 0.025,
              u0 + ((j + 1) * span) / pavers - 0.025,
              2.02,
              rear - 0.13,
              height - 0.16,
              height - 0.027,
            )
          }
          if (span > 4.3 && (i + k) % 3 !== 0)
            block(
              u0 + 0.31,
              u1 - 0.32,
              rear - 0.46,
              rear + 0.035,
              height - 0.17,
              height + 0.14 + (i % 3) * 0.13,
            )
        }
      }
      if (entry) {
        wall(0, a)
        wall(b, len)
        block(a - 0.31, a, -0.61, rear, -0.32, height + 0.13)
        block(b, b + 0.31, -0.61, rear, -0.32, height + 0.13)
        if (porch) {
          // A deep opening with a shadowed lintel and a split lintel cap.
          block(a, b, -0.2, rear, landing + 2.48, height)
          block(a - 0.34, b + 0.34, -0.42, 1.26, height - 0.06, height + 0.27)
          block(a, b, 0.065, rear, -0.34, landing - 0.016)
          block(a, b, rear - 0.39, rear, -0.34, height)
          place(walls, axis, rear - 1, landing, width / 8, 2.49 / 7.5, 0.56)
        } else {
          const reach = Math.min(4.59, (height - landing) * 2.46)
          place(flights, axis, 0.08, landing, width / 8, (height - landing) / 2.25, reach / 5.4)
          block(a, b, 0.08 + reach, rear, -0.33, height)
          block(a, b, 0.08, 0.08 + reach, -0.31, landing + 0.01)
        }
      } else wall(0, len)
      if (i > 0 && !front) {
        const pier = 0.31 + 0.18 * ((i + 1) % 3)
        block(-pier, pier, -0.49, 1.83, -0.24, height + 0.07)
        block(-pier - 0.12, pier + 0.12, -0.73, 0.91, -0.23, skirt + 0.26)
      }
      if (!run) continue
      // Keep the west turn back from the widest free camera arc.
      const start = turn && k < 0 && z === 27 ? 1.84 : i % 2 ? 0.76 : 1.37
      const end = len - (turn ? 4.92 : i % 3 === 0 ? 1.72 : 0.94)
      const breadth = end - start
      const apron = run + setback
      // Broad old tidal stairs, narrower uphill. Two flights have a
      // middle landing so their silhouettes break at different levels.
      if (layout === 'terraced') {
        for (let j = 0; j < 10; j++) {
          const y = -0.063 + ((j + 1) * (landing + 0.063)) / 10
          const nose = -apron + ((run - 0.72) * j) / 10 + (j >= 5 ? 0.72 : 0)
          block(
            start + j * 0.12,
            end - j * 0.25,
            nose,
            -setback,
            j === 0 ? -0.17 : y - (landing + 0.063) / 10,
            y,
          )
        }
      } else {
        place(
          flights,
          (start + end) / 2,
          -apron,
          -0.078,
          breadth / 8,
          (landing + 0.078) / 2.25,
          run / 5.4,
        )
      }
      block(start, end, -setback, 0.08, -0.2, landing)
      block(start - 0.58, start, -setback - 0.62, 0.63, -0.14, landing + 0.26)
      if (!turn) block(end, end + 0.51, -setback - 0.62, 0.66, -0.14, landing + 0.26)
      if (turn) {
        const height2 = Math.min(height - 0.16, landing + 1.79)
        place(
          flights,
          end,
          -1.26,
          landing,
          1.98 / 8,
          (height2 - landing) / 2.25,
          3.45 / 5.4,
          (-k * Math.PI) / 2,
        )
        block(end, end + 3.45, -2.26, 0.3, -0.2, landing + 0.008)
        block(end + 3.45, len - 0.33, -2.26, 0.3, -0.2, height2)
        block(end + 3.45, len - 0.33, -2.26, -1.92, height2 - 0.02, height2 + 0.24)
      }
      if ((i + k) % 3 === 0) {
        place(posts, start - 0.33, -setback - 0.21, landing + 0.24, 0.92, 0.41, 0.92)
      }
    }
  }
  batch('Wall', 'WALL', walls)
  batch('Slab', 'STEPS', courses).name = 'Landing'
  batch('Slab', 'BLOCK', blocks).name = 'Parapet'
  batch('Stair', 'FLIGHT', flights)
  batch('Post', 'POST', posts)
  const footing = batch('Slab', 'BLOCK', shoes)
  footing.name = 'Footing'
  return footing
}
