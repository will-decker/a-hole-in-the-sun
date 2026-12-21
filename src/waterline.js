import * as T from 'three'

// A top-down relief of the static castings at the waterline. Rasterize
// once from the placed meshes so ambient occlusion, shoals and leeward
// ripples still line up after changing the plan of either bank.
export const span = 160
const resolution = 800
const density = resolution / span
export const centerZ = -20
export const reliefUV = `(w.xz - vec2(0.,${centerZ}.)) / ${span}. + .5`

export function waterline(castings) {
  const map = new Uint8Array(resolution * resolution)
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone()
  const tr = new T.Matrix4()
  function project(p, positions, i) {
    p.fromBufferAttribute(positions, i).applyMatrix4(tr)
    p.x = (p.x + span / 2) * density - 0.5
    p.z = (p.z - centerZ + span / 2) * density - 0.5
  }
  // Only the top envelope is relevant. Height is packed into a single
  // channel. Reserve the low end for the shallowest submerged steps.
  function rasterize() {
    const ux = b.x - a.x,
      uz = b.z - a.z,
      vx = c.x - a.x,
      vz = c.z - a.z
    const det = ux * vz - vx * uz
    if (det >= -0.005) return
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)))
    const x1 = Math.min(resolution - 1, Math.floor(Math.max(a.x, b.x, c.x)))
    const z0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z)))
    const z1 = Math.min(resolution - 1, Math.floor(Math.max(a.z, b.z, c.z)))
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * vz - (z - a.z) * vx) / det
        const v = (ux * (z - a.z) - uz * (x - a.x)) / det
        if (u < -0.0001 || v < -0.0001 || u + v > 1.0001) continue
        const h = a.y + (b.y - a.y) * u + (c.y - a.y) * v
        const i = x + z * resolution
        if (h > 0) map[i] = Math.max(map[i], Math.min(255, 84 + h * 21))
      }
  }
  // The arch is hollow. Its top faces shadow the whole opening in a
  // plan view, so intersect the annulus with the tide plane instead.
  // Every radial casting rotates around the same local Z axis.
  function arch(m, positions) {
    m.getMatrixAt(0, tr)
    const [cx, cy, cz] = tr.elements.slice(12, 15)
    let inner = Infinity,
      outer = 0,
      depth = 0
    for (let j = 0; j < positions.count; j++) {
      const radius = Math.hypot(positions.getX(j), positions.getY(j))
      inner = Math.min(inner, radius)
      outer = Math.max(outer, radius)
      depth = Math.max(depth, Math.abs(positions.getZ(j)))
    }
    for (let x = 0; x < resolution; x++) {
      const dx = (x + 0.5) / density - span / 2 - cx
      const r = Math.hypot(dx, cy)
      if (r < inner || r > outer) continue
      const h = cy - Math.sqrt(Math.max(0, inner * inner - dx * dx))
      const value = Math.min(255, 84 + 21 * h)
      for (let z = 0; z < resolution; z++) {
        const dz = (z + 0.5) / density + centerZ - span / 2 - cz
        if (Math.abs(dz) > depth) continue
        const i = x + z * resolution
        map[i] = Math.max(map[i], value)
      }
    }
  }
  for (const m of castings) {
    if (!m.isInstancedMesh) continue
    const g = m.geometry,
      positions = g.attributes.position,
      idx = g.index.array
    if (m.name === 'Wedge') {
      arch(m, positions)
      continue
    }
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, tr)
      for (let j = 0; j < idx.length; j += 3) {
        project(a, positions, idx[j])
        project(b, positions, idx[j + 1])
        project(c, positions, idx[j + 2])
        rasterize()
      }
    }
  }
  const tex = new T.DataTexture(map, resolution, resolution, T.RedFormat)
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}
