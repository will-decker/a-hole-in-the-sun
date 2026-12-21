import { starling } from './starling.js'
import * as T from 'three'
import { material, deckHeight, smooth } from './common.js'
const litV = `
varying vec3 w,n,pigment;
uniform float clock;
#ifdef COAT
 attribute float _coat_wind;
#endif
void main(){
 vec3 p=position;
 #ifdef COAT
   float skirt=_coat_wind;
   p.x+=skirt*(.026*sin(clock*4.+p.z*13.)+.015*cos(clock*7.));
   p.z+=skirt*.025*cos(clock*3.+p.x*14.);
 #endif
 w=(modelMatrix*vec4(p,1.)).xyz;n=normalize(mat3(modelMatrix)*normal);
 pigment=pow(max(color.rgb,vec3(.0)),vec3(.4545));
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`
const litF = `
varying vec3 w,n,pigment;
void main(){
 vec3 N=normalize(n),V=normalize(cameraPosition-w);
 float key=max(0.,dot(N,normalize(vec3(.7,.55,-.47))));
 float rim=pow(1.-abs(dot(V,N)),3.);
 vec3 c=pigment*(.53+.21*N.y+.54*key);
 float back=max(0.,dot(V,-sun));
 vec3 glint=climate(vec3(.59,.68,.788),vec3(1.,.607,.264));
 #ifdef COAT
   // Warp and weft in the coat, damp at its lower edge.
   float lapel=smoothstep(.5,.68,pigment.r);
   vec2 clothUV=vec2(w.x-.42*w.z,w.y);
   vec4 cloth=field(clothUV*2.86);
   c*=1.+(.19*(cloth.g-.5)+.096*(cloth.r-.5))*lapel;
   c+=pigment*vec3(.113,.032,.026);
   c+=glint*lapel*.032*cloth.b;

   c+=glint*(.25*key*rim+.17*rim*back);
   c*=.69+.31*smoothstep(${deckHeight},${deckHeight}+.22,w.y);
 #else
   c+=glint*(.211*key*key+.295*rim)*(.41+.59*back);
   c+=vec3(.051,.063,.087)*max(0.,N.y);
 #endif
 c=extinction(c,w,.55);
 if(mode>.5)c=vec3(.848,.807,.75)*(.6+.21*N.y+.47*key+.105*N.z+rim*.08);
 if(mode>1.5)c=vec3(.96,.75,.486);
 gl_FragColor=vec4(tone(c),1.);
}`
// Continue beyond the original frame. Each bird banks out over the
// retaining wall on a different radius, then follows its tangent past
// the widest camera orbit. Position and speed are continuous at both joins.
export const flybyEnd = 13,
  flybyRadius = 0.59
const passes = [
  [-2.19, 4.7, 37.45, 5.85, 1.68, 0.24, 1.078],
  [-6.785, 5.2, 24.3, 11.8, 2.32, 0.19, 0.88],
  [6.49, 4.27, 29.4, 8.67, 2.29, 0.28, 0.99],
]
const up = new T.Vector3(0, 1, 0)
function flyby(g, i, t, beat) {
  const dt = t - 1.48
  const [x, y, z, v, scale, roll] = passes[i]
  const u = Math.max(0, t - 3.28)
  const rate = 0.245 + i * 0.037
  const arc = Math.min(u, 1.065 / rate)
  const angle = arc * rate
  const co = Math.cos(angle),
    si = Math.sin(angle)
  const along = dt - u + si / rate + (u - arc) * co
  const across = (1 - co) / rate + (u - arc) * si
  const climb = (i === 1 ? 4.6 : 2.84) * smooth(0, 2.42, u)
  g.position.set(
    x + along * v - across * 1.3 - (i === 2 ? 8.4 : 0) * Math.min(0, dt) ** 2,
    y + 0.9 * dt + climb + 0.049 * Math.sin(beat),
    z + 1.3 * along + across * v,
  )
  const bank = smooth(0, 0.89, u) * (1 - smooth(1.065 / rate - 0.71, 1.065 / rate + 0.3, u))
  const lift = Math.sin(Math.min(1, u / 2.42) * Math.PI)
  g.rotation.set(
    0.38 - 0.16 * i - 0.32 * bank,
    -0.15,
    roll + 0.14 * lift + 0.08 * Math.sin(beat),
    'ZYX',
  )
  if (angle) g.rotateOnWorldAxis(up, -angle)
  g.scale.setScalar(scale)
}
export function figures(scene, kit) {
  const clothing = material(litV, litF, { vertexColors: true, defines: { COAT: 1 } })
  const o = new T.Mesh(kit.Observer.geometry, clothing)
  o.name = 'Watcher'
  o.position.set(0, deckHeight, 12)
  scene.add(o)
  let specialist
  const plumage = material(litV, litF, { vertexColors: true }),
    heroes = []
  for (let i = 0; i < 4; i++) {
    const g = new T.Group()
    if (i !== 3)
      for (const name of ['Bird', 'WingL', 'WingR']) g.add(new T.Mesh(kit[name].geometry, plumage))
    scene.add(g)
    heroes.push(g)
  }
  function beat(i, angle, sweep) {
    const b = heroes[i].children
    b[1].rotation.set(angle, sweep, 0, 'YXZ')
    b[2].rotation.set(-angle, -sweep, 0, 'YXZ')
  }
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    bounds = new T.Sphere()
  const enabled = [true, true, true],
    probe = new T.Object3D()
  function updateView(camera) {
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
  }
  function inFrame(g) {
    // Include the full feather envelope and its reflected image.
    bounds.center.copy(g.position)
    bounds.radius = flybyRadius * g.scale.x
    if (frustum.intersectsSphere(bounds)) return true
    bounds.center.y *= -1
    return frustum.intersectsSphere(bounds)
  }
  function pose(s, camera) {
    const t = s.flight
    if (camera && t < flybyEnd) updateView(camera)
    clothing.wireframe = plumage.wireframe = s.mode === 2
    for (let i = 0; i < 3; i++) {
      const g = heroes[i]
      const dt = t - 1.48
      const flap = passes[i][6]
      g.visible = enabled[i] && t >= 0 && t < flybyEnd
      if (!g.visible) continue
      const f = (i === 0 ? 11.2 : 14.6 + i) * dt + i * 1.7
      flyby(g, i, t, f)
      // Avoid rendering a full 2048 px feather shadow after leaving frame.
      if (camera && !inFrame(g)) {
        g.visible = false
        continue
      }
      if (i !== 0 || !specialist)
        beat(i, 0.21 + (flap - 0.21) * Math.cos(f), 0.0075 * (1 - Math.cos(f)))
    }
    const g = heroes[3]
    g.visible = !!s.study
    if (s.study) {
      g.position.copy(s.study)
      g.scale.setScalar(1.83)
      g.rotation.set(s.bank ?? 0.29, s.heading ?? -0.075, s.lift ?? 0.16, 'ZYX')
    }
    specialist?.direct(s, s.study ? s.phase : (t - 1.48) * 12.2 + 2.35)
  }
  // At wide angles some paths start inside the viewport. Replay only
  // birds that can enter over an edge, and let a visible pass finish.
  pose.launch = (camera, current, cue) => {
    updateView(camera)
    if (current < flybyEnd && heroes.some((g, i) => i < 3 && g.visible && inFrame(g)))
      return current
    for (const start of [cue, 0]) {
      for (let i = 0; i < 3; i++) {
        flyby(probe, i, start, 0)
        enabled[i] = !inFrame(probe)
      }
      if (enabled.every(Boolean)) return start
    }
    return enabled.some(Boolean) ? 0 : flybyEnd
  }
  pose.shadow = (renderer) => specialist?.shadow(renderer)
  pose.attachDetail = () => {
    specialist = starling(scene, kit)
    heroes[0].clear()
    specialist.attach(heroes[0])
    specialist.attach(heroes[3])
  }
  if (kit.StarBody && kit.RoyalL) pose.attachDetail()
  return pose
}
