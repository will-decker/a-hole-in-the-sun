import { starling } from './starling.js'
import * as T from 'three'
import { material, smooth } from './common.js'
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
   c*=.69+.31*smoothstep(.18,.4,w.y);
 #else
   c+=glint*(.211*key*key+.295*rim)*(.41+.59*back);
   c+=vec3(.051,.063,.087)*max(0.,N.y);
 #endif
 c=extinction(c,w,.55);
 if(mode>.5)c=vec3(.848,.807,.75)*(.6+.21*N.y+.47*key+.105*N.z+rim*.08);
 if(mode>1.5)c=vec3(.96,.75,.486);
 gl_FragColor=vec4(tone(c),1.);
}`
export function figures(scene, kit) {
  const clothing = material(litV, litF, { vertexColors: true, defines: { COAT: 1 } })
  const o = new T.Mesh(kit.Observer.geometry, clothing)
  o.name = 'Watcher'
  o.position.set(0, 0.18, 12)
  scene.add(o)
  let specialist
  const plumage = material(litV, litF, { vertexColors: true }),
    heroes = []
  for (let i = 0; i < 5; i++) {
    const g = new T.Group()
    if (i !== 4)
      for (const name of ['Bird', 'WingL', 'WingR']) g.add(new T.Mesh(kit[name].geometry, plumage))
    scene.add(g)
    heroes.push(g)
  }
  function beat(i, angle, sweep) {
    const b = heroes[i].children
    b[1].rotation.set(angle, sweep, 0, 'YXZ')
    b[2].rotation.set(-angle, -sweep, 0, 'YXZ')
  }
  function pose(s) {
    const t = s.flight
    clothing.wireframe = plumage.wireframe = s.mode === 2
    for (let i = 0; i < 4; i++) {
      const g = heroes[i]
      const dt = t - 1.48
      const [x, y, z, v, scale, roll, flap] = [
        [-2.19, 4.36, 37.45, 5.85, 1.88, 0.24, 1.078],
        [-6.785, 5.942, 24.3, 9.34, 2.32, 0.19, 0.88],
        [5.35, 4.16, 29.4, 8.67, 2.29, 0.28, 0.99],
        [0.1, 9.6, 0.9, 12.6, 1.91, 0.22, 0.92],
      ][i]
      g.visible = t > 0.48 && t < 3.35
      if (!g.visible) continue
      const f = (i === 0 ? 11.2 : 14.6 + i) * dt
      g.position.set(
        x + dt * v - (i === 2 ? 10 : 0) * (1 - smooth(0.46, 1.43, t)),
        y + dt * (i === 3 ? 4.1 : 0.9) + 0.049 * Math.sin(f),
        z + dt * (i === 3 ? 14 : 1.3),
      )
      g.rotation.set(0.38 - 0.16 * i, -0.15, roll + 0.08 * Math.sin(f), 'ZYX')
      g.scale.setScalar(scale * smooth(0.5, i === 3 ? 1.32 : 0.99, t) * (1 - smooth(2.63, 3.35, t)))
      if (i !== 0 || !specialist) beat(i, 0.21 + (flap - 0.21) * Math.cos(f), 0.0075 * (1 - Math.cos(f)))
    }
    const g = heroes[4]
    g.visible = !!s.study
    if (s.study) {
      g.position.copy(s.study)
      g.scale.setScalar(1.83)
      g.rotation.set(s.bank ?? 0.29, s.heading ?? -0.075, s.lift ?? 0.16, 'ZYX')
    }
    specialist?.direct(s, s.study ? s.phase : (t - 1.48) * 12.2 + 1.61)
  }
  pose.shadow = (renderer) => specialist?.shadow(renderer)
  pose.attachDetail = () => {
    specialist = starling(scene, kit)
    heroes[0].clear()
    specialist.attach(heroes[0])
    specialist.attach(heroes[4])
  }
  if (kit.StarBody && kit.RoyalL) pose.attachDetail()
  return pose
}
