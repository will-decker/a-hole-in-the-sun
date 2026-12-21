import * as T from 'three'
import { clamp, material, mix, random, smooth } from './common.js'

// The banks are solid headlands cut back to the line of the retaining wall.
// A continuous height field crosses the joints between the stone bays.
export function shore(scene, banks) {
  const rand = random(17335)
  const heights = Float32Array.from({ length: 256 * 256 }, () => rand() - 0.5)
  function noise(x, z) {
    const i = Math.floor(x),
      j = Math.floor(z)
    const f = smooth(0, 1, x - i),
      g = smooth(0, 1, z - j)
    const x0 = i & 255,
      x1 = (i + 1) & 255,
      y0 = (j & 255) * 256,
      y1 = ((j + 1) & 255) * 256
    return mix(
      mix(heights[y0 + x0], heights[y0 + x1], f),
      mix(heights[y1 + x0], heights[y1 + x1], f),
      g,
    )
  }
  const vertices = [],
    triangles = [],
    salinity = []
  for (const k of [-1, 1]) {
    const stations = banks[k < 0 ? 0 : 1]
    const offset = vertices.length / 3
    const width = 39
    let bay = 0
    for (let row = 0; row <= 200; row++) {
      const z = -120 + row * 1.065
      while (bay < stations.length - 2 && z > stations[bay + 1][1]) bay++
      const [x0, z0, h0] = stations[bay]
      const [x1, z1, h1 = h0] = stations[bay + 1]
      const u = clamp((z - z0) / (z1 - z0))
      const edge = mix(x0, x1, u)
      const lip = mix(h0, h1, u)
      const ridge = 1.8 + 1.25 * Math.sin(z * 0.19 + k) + 2.3 * noise(z * 0.1, k)
      for (let j = 0; j < width; j++) {
        const d = 1.74 + j * (0.68 + j * 0.037)
        const X = k * (edge + d + 0.34 * (rand() - 0.5))
        const Z = z + 0.49 * (rand() - 0.5)
        const cap = Math.hypot(X, Z)
        const shale =
          noise(0.082 * X, 0.146 * Z) + 0.43 * noise(0.29 * X, 0.27 * Z) + 0.18 * noise(X, Z)
        const ridgeLine = noise(0.029 * X, 0.038 * Z) * 7.2 + ridge + shale * 2.45
        const shoulder = smooth(7.1, 21, d)
        const folds = 1.2 + 4.6 * noise(X * 0.065, Z * 0.057) + 1.8 * shale
        const climb = 1.3 + smooth(14, 50, d) * 4.2
        // Keep the cut clear beneath the stairs. Outboard, bring the scree
        // almost up to the rear paving so there is no bright line of sky.
        const apron = smooth(5.28, 7.76, d)
        const berm = mix(0.49 + shale * 0.46, lip * 0.79 + 0.36 + shale * 1.5, apron)
        let h = mix(berm, climb + ridgeLine + folds * 0.55, shoulder)
        h *= 1 - smooth(86, 129, cap) * 0.51
        h = mix(Math.max(0.23, h), -3.4, smooth(115, 141, cap))
        if (!j || row === 0 || row === 200 || j === width - 1) h = -3.75
        vertices.push(X, h, Z)
        salinity.push(shoulder, 0.32 * shale + 0.5)
        if (row && j) {
          const a = offset + row * width + j
          const b = a - width
          if (rand() > 0.51) triangles.push(a - 1, a, b, a - 1, b, b - 1)
          else triangles.push(a, b, b - 1, a, b - 1, a - 1)
        }
      }
    }
  }
  // The end of each retaining wall dies into a set of overlapping spits.
  // Leave an open notch at the horizon, framed by low eroded outcrops.
  // All of the headlands share the same terrain draw and reflection pass.
  function headland(x, z, rx, rz, height, yaw) {
    const offset = vertices.length / 3
    const cols = 54,
      bands = 11
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    for (let j = 0; j <= bands; j++) {
      const d = j / bands
      for (let i = 0; i < cols; i++) {
        const a = (Math.PI * 2 * i) / cols
        const dx = rx * Math.sin(a),
          dz = rz * Math.cos(a)
        const lobe = 0.84 + 0.5 * noise((x + dx) * 0.08, (z + dz) * 0.18)
        const q = d * lobe
        const X = x + (c * dx + s * dz) * q
        const Z = z + (c * dz - s * dx) * q
        const strata = noise(X * 0.16, Z * 0.22) + 0.43 * noise(X * 0.48, Z * 0.61)
        const top = height * (1 - 0.84 * d * d + strata * 0.59) + 0.21 * strata
        const h = mix(top, -1.8, smooth(0.77, 1, d))
        vertices.push(X, h, Z)
        salinity.push(0.3 + 0.7 * d, 0.48 + 0.43 * strata)
        if (j === 0) continue
        const base = offset + j * cols,
          m = base + i,
          n = base + ((i + 1) % cols)
        triangles.push(m, n, n - cols)
        if (j > 1) triangles.push(m, n - cols, m - cols)
      }
    }
  }
  for (const k of [-1, 1]) {
    headland(k * 48, -109, 26, 32, 6.2 + k * 0.78, k * 0.42)
    headland(k * 43, -94, 21, 15, 4.68 - k * 0.6, k * 0.34)
    headland(k * 86, 66, 26, 25, 5.89, -k * 0.54)
    headland(k * 36, -92 - k * 5, 21, 11, 2.36 + k * 0.21, k * 0.58)
    headland(k * 28, -89 - k * 4, 17, 6.9, 1.15 + k * 0.34, k * 0.26)
    headland(k * 86, 68, 26, 32, 6.1, -k * 0.7)
  }
  // Smaller fans bear against the dry side of the low parapets.
  headland(-37, -69, 6, 12, 3.18, 0.15)
  headland(42, -72, 9, 16, 4.62, 0.11)
  headland(-42, -43, 9, 14, 5.27, -0.21)
  headland(40, -34, 8, 9, 4.82, -0.1)
  headland(-25, -77, 6, 3.6, 0.78, -0.33)
  headland(21, -91, 8.6, 5.1, 1.27, 0.31)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(salinity, 2))
  geo.setIndex(triangles)
  const basalt = material(
    `
    varying vec3 w;
    varying vec2 drift;
    void main(){
      drift=uv;
      w=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`,
    `
    varying vec3 w;
    varying vec2 drift;
    void main(){
      if(isMirror>.5&&w.y<0.) discard;
      vec3 normal=normalize(cross(dFdx(w),dFdy(w)));
      if(normal.y<0.) normal=-normal;
      vec2 st=w.xz+vec2(.146,.79)*w.y;
      vec4 strata=field(.071*st);
      vec4 grit=field(.43*st+.12*strata.ag);
      float striation=w.y*2.16+.27*w.x-.12*w.z+strata.r*1.2;
      float vein=smoothstep(.49,.93,.46*strata.a+.33*grit.r+.21*cos(striation));
      float slope=smoothstep(.36,.94,normal.y);
      float color=.27+.49*drift.y+.22*strata.g+.34*grit.r-.22*vein;
      float sunlit=max(0.,dot(normal,normalize(vec3(.72,.34,-.48))));
      vec3 salt=climate(vec3(.42,.406,.402),vec3(.48,.34,.26));
      vec3 rock=climate(vec3(.162,.18,.204),vec3(.195,.129,.134));
      vec3 c=mix(rock,salt,.31*slope+.17*grit.g);
      c=c*color+climate(vec3(.32),vec3(.49,.224,.085))*sunlit*(.41+.56*strata.g);
      c*=.72+.28*drift.x;
      float shade=.55+.45*smoothstep(.14,2.2,w.y);
      float fog=1.-exp(-(.00267+.036*mist*mist)*distance(cameraPosition,w));
      fog+=.46*exp(-max(0.,w.y)*.71)*smoothstep(32.,98.,distance(cameraPosition,w));
      c=mix(c*shade,air(),clamp(fog,.0,.95));
      if(mode>.5)c=mix(vec3(.52+.21*normal.y)*shade,vec3(.788,.78,.761),clamp(fog,0.,.95));
      if(mode>1.5)c=vec3(.255,.245,.233);
      gl_FragColor=vec4(tone(c),1.);
    }`,
    { side: T.DoubleSide },
  )
  const mesh = new T.Mesh(geo, basalt)
  mesh.name = 'Cut banks'
  scene.add(mesh)
  return mesh
}
