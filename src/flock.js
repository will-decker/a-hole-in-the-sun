import * as T from 'three'
import { material, uni, smooth, tau, mirrorLayer, plumageLayer } from './common.js'
import { murmuration, count } from './murmuration.js'
// A second instanced mesh resolves the closer views of the flock.
// Distances and vertex displacements are measured about the same shoulder
// origin as the 32-triangle GLB. All deformation remains purely rotational.
function flybyGeometry() {
  const positions = [],
    indices = [],
    vanes = []
  function vertex(x, y, z, vane = 0) {
    positions.push(x, y, z)
    vanes.push(vane)
    return vanes.length - 1
  }
  // Six elliptical stations round the keel, cheek and forehead.
  const rings = [
    [-0.203, -0.042, 0.018, 0.022],
    [-0.117, -0.029, 0.042, 0.052],
    [-0.009, -0.014, 0.058, 0.062],
    [0.073, 0.003, 0.041, 0.041],
    [0.123, 0.021, 0.039, 0.039],
    [0.162, 0.023, 0.017, 0.019],
  ]
  for (const [x, y, h, r] of rings) {
    for (let j = 0; j < 6; j++) {
      const a = (j * tau) / 6
      vertex(x, y + h * Math.cos(a), r * Math.sin(a))
    }
  }
  for (let i = 0; i < 30; i++) {
    const k = i % 6 === 5 ? i - 5 : i + 1
    indices.push(i, k, k + 6, i, k + 6, i + 6)
  }
  const bill = vertex(0.242, 0.023, 0),
    rump = vertex(-0.223, -0.042, 0)
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    indices.push(rump, j, i, 30 + i, 30 + j, bill)
  }
  // Scallop the tail fan. Keep its base seated in the rump.
  const base = vertex(-0.137, -0.033, 0)
  for (let j = -4; j <= 4; j++) {
    const u = j / 4
    const id = vertex(-0.311 + 0.023 * u * u + 0.014 * (j & 1), -0.046 - 0.015 * u * u, 0.062 * u)
    if (j > -4) indices.push(base, id - 1, id)
  }
  for (const side of [-1, 1]) {
    const end = (x, y, z) => vertex(x, y, side * z, 1)
    const triangle = (a, b, c) => (side > 0 ? indices.push(a, c, b) : indices.push(a, b, c))
    // A cambered strip from the shoulder through the wrist.
    const rows = [
      [0.041, -0.133, 0.012, 0.001],
      [0.058, -0.146, 0.092, 0.012],
      [0.091, -0.111, 0.178, 0.025],
      [0.083, -0.084, 0.259, 0.013],
    ]
    let prev
    for (const [fore, aft, span, h] of rows) {
      const a = end(fore, h, span)
      end(fore * 0.51 + aft * 0.49, h + 0.014, span)
      end(aft, h - 0.009, span)
      if (prev != null)
        for (let j = 0; j < 2; j++) {
          triangle(prev + j, a + j, a + j + 1)
          triangle(prev + j, a + j + 1, prev + j + 1)
        }
      prev = a
    }
    // Sweep the outer primaries back, splitting the last few centimetres
    // into individual tapered tips instead of ending in a single triangle.
    const center = end(-0.009, 0.016, 0.337)
    const fan = [
      prev,
      [0.077, 0.003, 0.326],
      [0.056, -0.005, 0.398],
      [0.031, -0.013, 0.439],
      [0.007, -0.016, 0.468],
      [0.005, -0.014, 0.438],
      [-0.021, -0.018, 0.491],
      [-0.03, -0.016, 0.449],
      [-0.056, -0.021, 0.498],
      [-0.059, -0.018, 0.437],
      [-0.091, -0.019, 0.484],
      [-0.089, -0.016, 0.418],
      [-0.119, -0.014, 0.454],
      [-0.107, -0.008, 0.387],
      [-0.138, -0.005, 0.412],
      [-0.114, 0.001, 0.352],
      [-0.142, 0.002, 0.37],
      [-0.123, 0.003, 0.32],
      [-0.14, 0.004, 0.324],
      prev + 2,
      prev + 1,
      prev,
    ]
    let last = prev
    for (const p of fan.slice(1)) {
      const id = Array.isArray(p) ? end(...p) : p
      triangle(center, last, id)
      last = id
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('vane', new T.Float32BufferAttribute(vanes, 1))
  geo.computeVertexNormals()
  return geo
}
// xy is measured on the z=-12 focal plane. This lets the flock occupy a
// substantial depth without distorting its circular projection at totality.
const wing = `
uniform float clock,split,front,dive;
attribute vec4 trajectory;
attribute vec4 direction;
attribute float swing;
attribute vec4 phase;
#ifdef FLYBY
attribute float vane;
varying vec3 flightNormal;
#endif
varying vec3 w;
varying float shine;
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
void main(){
  #ifdef FLYBY
    vec3 N=normal;
  #endif
  float seed=phase.x;
  float flapping=phase.y*clock+seed+swing;
  float beat=sin(flapping);
  float pulse=sin(seed+clock*1.82);
  vec3 p=trajectory.xyz;
  p.xy+=vec2(.063*cos(seed+clock*5.),.052*beat);
  p.z+=.064*sin(seed+clock*2.61);
  float part=min(split,1.);
  p.xy*=.984-.031*part;
  float r=length(p.xy);
  float edge=smoothstep(8.09-1.*part,10.39-1.25*part,r);
  vec2 dir=vec2(.924,.382),away=vec2(-dir.y,dir.x);
  float h=dot(p.xy,away);
  float along=dot(p.xy,dir);
  // The traveling cut raises two curling banks.
  float gate=split*(1.-smoothstep(front-2.5,front+1.8,along));
  float force=(2.*smoothstep(-.32,.32,h)-1.)*gate*exp(-.135*abs(h))*(.561+.49*phase.z+.27*pulse);
  p.xy+=away*force;
  p.xy+=gate*.045*vec2(-p.y,p.x);
  // As the camera crosses the rear ranks the two banks turn around
  // the optical axis. Keep a continuous open lane between the wings.
  if(dive>.0){
    float len=length(p.xy);
    float range=1.-smoothstep(1.,6.6,len);
    float aperture=1.96+.48*phase.w+.23*sin(seed+clock*4.);
    p.xy*=1.+dive*range*aperture/max(len,.001);
    p.xy=rot(dive*(.13+.024*p.z)*range)*p.xy;
  }
  p.z=clamp(p.z,-9.1,8.);
  float size=(1.24+phase.z*.369-.234*part)*mix(1.,.435,edge);
  float k=(55.-p.z)/55.;
  p.xy=vec2(0.,2.5)+(p.xy+vec2(0.,9.41))*k;
  p.z-=12.;
  p.y=max(p.y,1.72+.16*pulse+1.8*smoothstep(8.,12.,abs(p.x)));
  p.y=max(p.y,9.0*smoothstep(17.,22.,abs(p.x)));
  vec3 b=position;
  // The beak follows the flight vector. Bodies roll into the turn.
  vec3 travel=direction.xyz;
  travel.xy+=.18*vec2(cos(seed),sin(seed))+.53*force*away;
  travel.y=clamp(travel.y,-1.55*length(travel.xz),1.55*length(travel.xz));
  vec3 F=normalize(travel+vec3(.0004,.0003,.0005));
  vec3 S=normalize(cross(F,vec3(0.,1.,0.)));
  vec3 U=cross(S,F);
  mat3 attitude=mat3(F,U,S);
  mat2 bank=rot(.76*direction.w+.37*sin(2.*clock+p.x*.49+p.z*.22)+.34*pulse+.23*(phase.z-.5));
  float glide=.25*smoothstep(.38,.96,sin(seed*.7+clock*2.78))*(1.-trajectory.w);
  #ifdef FLYBY
    float lag=.51*smoothstep(.14,.497,abs(b.z));
    mat2 flap=rot(-sign(b.z)*vane*(.26+(.96-glide)*sin(flapping-lag)));
    b.yz=flap*b.yz;
    N.yz=bank*flap*N.yz;
    flightNormal=attitude*N;
  #else
    // The original GLB stores the two wing fans after the fixed body
    // and tail vertices. Do not bend the tail with the downstroke.
    float flapMask=step(14.,float(gl_VertexID));
    b.yz=rot(-sign(b.z)*flapMask*(.26+beat*(.96-glide)))*b.yz;
  #endif
  b.yz=bank*b.yz;
  b=attitude*b;
  w=p+b*size;
  shine=phase.z*.38+.18*beat+.16*edge+.24*abs(position.z)+.23*trajectory.w;
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`
const birdFrag = `
uniform float flyby;
#ifdef FLYBY
varying vec3 flightNormal;
#endif
varying vec3 w;
varying float shine;
void main(){
  // Complementary coverage keeps silhouettes opaque through the LOD dissolve.
  #ifdef FLYBY
    if(flyby<1. && speckle()+.5>=flyby)discard;
  #else
    if(isMirror<.5 && flyby>0. && speckle()+.5<flyby)discard;
  #endif
  vec3 c=climate(vec3(.048,.06,.071),vec3(.045,.029,.027))+vec3(.093,.067,.048)*shine;
  #ifdef FLYBY
    vec3 N=normalize(flightNormal);
    vec3 V=normalize(cameraPosition-w);
    if(dot(N,V)<0.)N=-N;
    float rim=pow(1.-abs(dot(N,V)),3.);
    float sky=sat(.49+.51*N.y);
    float glint=sat(dot(N,normalize(vec3(.65,.58,-.49))));
    float range=distance(cameraPosition,w);
    float strength=1.-smoothstep(7.,23.,range);
    // At full zoom the nearest wing edges can span dozens of pixels.
    // Open up the shadow detail slightly without losing the eclipse.
    float nearBank=(1.-smoothstep(28.,45.,range))*smoothstep(13.,26.,range);
    c+=nearBank*(vec3(.046,.051,.067)*sky+vec3(.146,.081,.034)*(glint*glint+.6*rim));
    c+=strength*(vec3(.029,.031,.042)*sky+vec3(.129,.065,.025)*(glint*glint+.65*rim));
  #endif
  c=extinction(c,w,.57);
  float flare=smoothstep(.845,.999,dot(normalize(w-cameraPosition),sun));
  c+=vec3(.105,.048,.016)*flare*cut*sunset*(.17+shine);
  if(mode>.5)c=extinction(vec3(.55,.519,.48)*(.68+.55*shine),w,.6);
  if(mode>1.5)c=vec3(.38,.388,.407);
  gl_FragColor=vec4(tone(c),1.);
}`
export function flock(scene, geometry) {
  const sim = murmuration()
  Object.assign(uni, {
    dive: { value: 0 },
    split: { value: 0 },
    front: { value: 12 },
    flyby: { value: 0 },
  })
  const geo = geometry.clone()
  const dynamic = (values, size) =>
    new T.InstancedBufferAttribute(values, size).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('trajectory', dynamic(sim.position, 4))
  geo.setAttribute('direction', dynamic(sim.direction, 4))
  geo.setAttribute('swing', dynamic(sim.swing, 1))
  geo.setAttribute('phase', new T.InstancedBufferAttribute(sim.phase, 4))
  const mesh = new T.InstancedMesh(geo, material(wing, birdFrag, { side: T.DoubleSide }), count)
  mesh.name = 'Murmuration'
  scene.add(mesh)
  mesh.frustumCulled = false
  const detail = flybyGeometry()
  for (const name of ['trajectory', 'direction', 'swing', 'phase'])
    detail.setAttribute(name, geo.getAttribute(name))
  const close = new T.InstancedMesh(
    detail,
    material(wing, birdFrag, {
      side: T.DoubleSide,
      defines: { FLYBY: 1 },
    }),
    count,
  )
  close.name = 'Murmuration · Flyby'
  close.layers.set(plumageLayer)
  close.frustumCulled = false
  close.visible = false
  scene.add(close)
  // Trigger only after a real stroke through the disc, not a click.
  return {
    // The dive uses a separate shader and denser geometry. Prepare a
    // single instance after first paint so the transition needn't compile it.
    prepareDive(renderer, camera) {
      const previous = renderer.getRenderTarget()
      const buffer = new T.WebGLRenderTarget(2, 2, { samples: 4 })
      const visible = close.visible
      try {
        close.visible = true
        close.count = 1
        renderer.setRenderTarget(buffer)
        renderer.render(close, camera)
      } finally {
        close.count = count
        close.visible = visible
        renderer.setRenderTarget(previous)
        buffer.dispose()
      }
    },
    stroke(x, y, first, hover) {
      sim.stroke(x, y, first, hover)
    },
    release() {
      sim.release()
    },
    reset(...args) {
      sim.reset(...args)
    },
    get hover() {
      return sim.hover
    },
    get energy() {
      return sim.energy
    },
    advance(dt, s) {
      sim.advance(dt, s)
      for (const key of ['trajectory', 'direction', 'swing']) geo.attributes[key].needsUpdate = true
      uni.dive.value = s.dive || 0
      uni.split.value = s.split
      uni.front.value = s.front
      // Use the denser wing fans for a close orbit as well as the camera
      // rail. Measure range in the basin so an oblique view alone cannot
      // switch detail. The portrait is a separate shot.
      const near = s.study || !s.eye ? 0 : 1 - smooth(24.5, 28.6, Math.hypot(s.eye.x, s.eye.z))
      uni.flyby.value = near
      mesh.layers.set(near < 1 ? 0 : mirrorLayer)
      close.visible = near > 0
      mesh.material.wireframe = close.material.wireframe = s.mode === 2
    },
  }
}
