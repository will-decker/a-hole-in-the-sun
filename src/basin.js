import * as T from 'three'
import { finishLens } from './finish.js'
import { V, uni, material, tau, random, deckHeight } from './common.js'

// One periodic 6 m stone relief map, made once. A regular octaves-of-noise
// texture alone loses the individual air pockets and chipped edges in close-up.
// R holds trapped air and exposed gravel, G the light-facing lips, B fractures.
function castSurface() {
  const n = 768,
    bytes = new Uint8Array(n * n * 4),
    rng = random(41259221)
  function pit(x, y, r, h, weight, channel) {
    for (let j = Math.floor(y - h); j <= y + h; j++) {
      const v = (j - y) / h
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        const u = (i - x) / r
        const d = 1 - u * u - v * v
        if (d <= 0) continue
        const index = 4 * (((j + n) % n) * n + ((i + n) % n))
        const relief = weight * Math.min(1, d * 2)
        bytes[index + channel] = Math.max(bytes[index + channel], relief)
        const rim = relief * Math.max(0, (u - 0.58 * v) * 2)
        bytes[index + 1] = Math.min(255, Math.max(bytes[index + 1], rim))
      }
    }
  }
  for (let i = 0; i < 840; i++) {
    const x = rng() * n,
      y = rng() * n
    for (let j = 0; j < 22; j++) {
      const r = 0.72 + 3.25 * rng() ** 5
      pit(x + 29 * rng(), y + 19 * rng(), r, r * (0.33 + rng() * 0.69), 101 + rng() * 150, 0)
    }
  }
  function crack(x, y, angle, steps, weight, branch) {
    const heading = angle
    for (let j = 0; j < steps; j++) {
      const pressure = (1 - j / steps) ** 0.51
      angle += (rng() - 0.5) * 1.11 + (heading - angle) * 0.22
      const ux = Math.cos(angle),
        uy = Math.sin(angle),
        run = 1.3 + 5 * rng()
      for (let k = 0; k < run; k++) {
        const r = (branch ? 0.84 : 1.08) * (0.89 + 0.42 * rng()) * (0.57 + 0.68 * pressure)
        pit(x + ux * k, y + uy * k, r, r, weight * pressure, 2)
      }
      if (!branch && rng() < 0.092)
        crack(x, y, angle + (rng() > 0.5 ? 1.06 : -0.94), 5 + 18 * rng(), weight * 0.72, true)
      x += ux * run
      y += uy * run
    }
  }
  for (let i = 0; i < 18; i++)
    crack(rng() * n, rng() * n, tau * rng(), 17 + 45 * rng(), 196 + 59 * rng(), false)
  const tex = new T.DataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
const reflect = `
uniform sampler2D reflection;
uniform mat4 reflectVP;
vec2 mirrorUV(vec3 p){
 vec4 q=reflectVP*vec4(p,1.);
 return q.xy/q.w*.5+.5;
}
float glare(vec3 p, float width){
 vec3 d=normalize(p-eye);
 float along=length(normalize(d.xz)-normalize(sun.xz));
 return exp(-sq(along/width))*smoothstep(.007,.117,-d.y)*exp(-sq((d.y+sun.y)/.46));
}
`
const stoneVertex = `
varying vec3 w,n,local;
varying float ao;
void main(){
 mat4 tr=modelMatrix*instanceMatrix;
 w=(tr*vec4(position,1.)).xyz;
 n=normalize(mat3(tr)*normal);
 ao=color.r;
 local=position;
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`
const stoneFrag =
  reflect +
  `
uniform sampler2D relief;
varying vec3 w,n,local;
varying float ao;
float hash21(vec2 p){
 vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
// Signed incisions include a narrow sunward bevel, filtered in screen space.
float groove(float x,float r){
 float aa=max(r,fwidth(x)*.58);
 return (exp(-sq(x/aa))-.53*exp(-sq((x-aa*1.32)/aa)))*min(1.,1.8*r/aa);
}
void main(){
 if(isMirror>.5&&w.y<0.) discard;
 vec3 N=normalize(n);
 #ifdef ARCH
   // Blend shading across the radial joins while preserving the casting bevels.
   if(abs(N.z)<.02&&abs(dot(N.xy,normalize(w.xy-vec2(0.,9.5))))>.95)
      N=vec3(normalize(w.xy-vec2(0.,9.5))*sign(dot(N.xy,w.xy-vec2(0.,9.5))),0.);
 #endif
 vec3 side=normalize(vec3(.923,.42,-.36));
 float light=max(0.,dot(N,side));
 float occl=sqrt(max(.05,ao))*(.58+.42*smoothstep(.0,.61,w.y));
 vec2 uv=vec2(w.x+w.z,w.y);
 if(abs(N.y)>.72)uv=vec2(w.x+.13*w.y,w.z);
 #ifdef PIER
   uv=w.xz;
 #endif
 #ifdef ARCH
   // A continuous grain on the cylindrical inner and outer formwork.
   float radial=length(w.xy-vec2(0.,9.5));
   if(abs(N.z)<.64)uv=vec2(w.z,local.y);
 #endif

 vec4 stone=field(uv*.124),grain=field(uv*vec2(.57,.057)),pits=field(uv*.391);
 vec3 reliefMap=texture2D(relief,uv/6.).rgb;
 vec4 runs=field(uv*vec2(.23,.018)+.041*stone.ar);
 float pore=smoothstep(.72,.94,pits.g);
 float flake=smoothstep(.57,.8,stone.g+.12*runs.g);
 float grainSum=dot(stone.rg-.5,vec2(.117,.101))+dot(pits.gb-.5,vec2(.092,.057));
 grainSum+=reliefMap.g*.188-reliefMap.r*.20-reliefMap.b*.24-pore*.095;
 float dark=0.,rim=0.,stain=0.,bleach=0.;
 #ifndef PIER
   float plank=uv.x*3.27+.024*stone.g+.035*runs.r;
   float strip=floor(plank+.5);
   float shift=hash21(vec2(strip,3.1));
   float plankEdge=fract(plank+.5)-.5;
   float tier=(uv.y+.258*step(.8,shift)+.021*stone.g)/1.67;
   float left=fract(tier+.5)-.5;
   float end=fract(uv.x*.667+floor(tier+.5)*.164+.006*grain.g+.5)-.5;
   dark+=groove(plankEdge,.026)*(.061+.061*flake);
   dark+=groove(left,.008)*(.048+.072*flake)+groove(end,.007)*.061;
   // Darker, narrow vertical stains collect below the horizontal cold joints.
   float runoff=pow(1.-fract(-tier),4.)*smoothstep(.35,.77,runs.g+.15*shift);
   stain+=.158*runoff+.074*smoothstep(.55,.78,runs.r);
   bleach+=.064*smoothstep(.53,.75,runs.g)*smoothstep(.38,.67,grain.r);
   grainSum+=dot(grain.rg-.5,vec2(.048,.079))+.061*(shift-.5);
   grainSum+=(hash21(floor(vec2(uv.x*.667+floor(tier+.5)*.164,tier)+.5))-.5)*.052;
   grainSum+=.074*(runs.g-.5);
   grainSum*=.88;
   float salt=w.y+.46*(stone.r-.57)+.19*(stone.g-.43)+.14*(pits.g-.5);
   stain+=(1.-smoothstep(.18,.43,salt))*.28;
   bleach+=exp(-abs(salt-.51)*16.)*.079;
   // Pores in the rising mist, with fine calcium at the tide mark.
   rim+=exp(-abs(w.y-.036+.012*runs.r)*63.)*(.081+.15*flake);
 #endif
 vec3 base=climate(vec3(.479,.497,.51),vec3(.443,.374,.362));
 vec3 sunny=climate(vec3(.37,.37,.36),vec3(.743,.459,.212));
 float fill=.843+N.z*.124+N.y*.17;
 #ifdef ARCH
   float interior=1.-smoothstep(10.61,10.78,radial);
   float edgeLight=smoothstep(11.94,12.8,radial);
   fill*=1.-.44*interior;
   light*=.59+.68*interior;
   fill+=.189*w.x/12.8;
   light+=.166*max(0.,w.x/12.8)*max(0.,N.z);
   float ground=smoothstep(.02,1.12,w.y);
   fill*=.74+.26*ground;
   light+=.073*edgeLight*max(0.,N.z);
   float x=abs(w.x);
   occl*=1.-.54*exp(-max(0.,x-11.5)*2.9)*(1.-smoothstep(4.9,6.,w.y));
   light+=interior*.2*sat(.9-w.y*.067);
   // Radius and angle of the actual bolt cups from the Blender casting.
   float tieRadius=local.x<11.65?11.15:12.25;
   vec2 hole=vec2(.99729,.07356*sign(local.y))*tieRadius;
   vec2 delta=local.xy-hole;
   vec2 turn=vec2((w.x*local.x+(w.y-9.5)*local.y),((w.y-9.5)*local.x-w.x*local.y))/sq(radial);
   vec2 down=vec2(dot(delta,vec2(turn.x,-turn.y)),dot(delta,turn.yx));
   float front=smoothstep(1.07,1.15,abs(local.z));
   dark+=.129*exp(-sq(length(delta)*11.))*front;
   stain+=.161*front*exp(-sq((down.x+.027*(runs.g-.5))/.043)-abs(down.y)*3.2)*smoothstep(-.01,.059,-down.y);
   float joint=(local.x*.09849-abs(local.y));
   dark+=exp(-abs(joint)*37.)*(.091+.194*flake);
   dark+=exp(-abs(radial-10.613)*23.)*.082;
   rim+=exp(-abs(radial-12.797)*46.)*sat(.38+.067*w.x+.021*w.y)*(.77+.18*stone.r);
   rim+=exp(-abs(radial-10.61)*38.)*max(.0,-w.x/12.)*.49;
   light+=.14*interior*sat(-w.x/10.)*(.37+cut*.63);
   // Slight warm bounce through the aperture as the bright cut opens.
   light+=.094*cut*interior;
 #endif
 #ifdef WALL
   fill*=.43+.23*smoothstep(0.,8.,w.y);
   light*=.64;
   float flange=smoothstep(-.373,-.09,local.z);
   occl*=.75+.25*flange;
   rim+=.11*flange*max(.0,N.z);
   rim+=.51*exp(-abs(local.y-7.49)*16.);
   dark+=.23*exp(-abs(abs(local.x)-3.98)*24.);
 #endif
 #ifdef FOOT
   // Grazing sun catches the left cheek and the opposite outer slope.
   float ridge=11.635-.036*(w.y+.6);
   float across=abs(w.x)-ridge;
   float cheek=1.-smoothstep(-.085,-.045,across);
   float seat=1.-smoothstep(1.33,1.36,local.z);
   float sunlit=mix(step(0.,w.x),step(w.x,0.),cheek)*(1.-seat);
   occl*=1.-.41*seat;
   rim+=.28*cheek*sunlit;
   fill*=.47+.22*sunlit;
   light=(.02+.41*sunlit)*smoothstep(-.1,.65,w.y);
   rim+=.17*exp(-abs(across+.063)*70.);
   dark+=.17*exp(-abs(across-.067)*38.);
   dark+=.09*groove(fract((w.y+.16)/1.32)-.5,.014);
   stain+=.34*(1.-smoothstep(.13,.48,w.y+.16*(runs.r-.5)));
   float holes=length(fract(vec2(uv.x*.72,uv.y*.83)+vec2(.13,.25))-.5);
   dark+=.24*exp(-sq(holes/.034));
 #endif
 #ifdef STEPS
   fill*=.36+.45*N.y;
   float rise=fract(local.y*4.+.001);
   dark+=.095*(1.-smoothstep(.0,.52,rise))*(1.-N.y);
   dark+=.078*groove(fract(local.x*.58+.5)-.5,.012);
   rim+=.085*smoothstep(.8,1.,rise);
   light*=.68;
   rim+=.24*max(.0,N.y)*smoothstep(.59,.96,fract(-local.z/.60));
   dark+=exp(-abs(abs(local.x)-3.95)*24.)*.22;
   rim+=.064*max(0.,N.y);
 #endif
 #ifdef POST
   dark+=.21*(1.-smoothstep(.0,.63,w.y));
   rim+=.09*max(.0,N.x);
 #endif
 #ifdef PIER
   occl=.58+.42*sqrt(ao);
   fill=.69;
   light=.16;
   grainSum+=.178*(stone.g-.5)+.081*(pits.g-.5);
 #endif
 vec3 c=(base*fill+sunny*light+grainSum+bleach-dark)*occl;
 c*=1.-stain*vec3(.68,.83,.88);
 c+=sunny*rim;
 #ifdef PIER
   if(isMirror<.5&&N.y>.7){
     // The crown of a slab dries first. Water pools in the chipped margins
     // and gives each wet patch its own reflected silhouette.
     vec2 dist=vec2(.925,1.)-abs(local.xz);
     float edge=min(dist.x,dist.y);
     float slab=hash21(floor((w.xz-local.xz)*4.+.5));
     float chip=exp(-edge*(12.+14.*stone.r));
     float level=.61*stone.r+.17*pits.a+.22*runs.r+.21*(stone.g-.5)+.13*(slab-.5)+.12*chip;
     float pool=smoothstep(.493,.555,level);
     float grit=(stone.g-.5)*.93+(pits.g-.5)*.76+(pits.b-.5)*.42;
     float wet=.11+.23*pool+.086*grit;
     vec2 coord=mirrorUV(w)+(.017-.013*pool)*(pits.gb+stone.ga-1.);
     vec3 ref=texture2D(reflection,clamp(coord,.001,.999)).rgb;
     float path=glare(w,.018+.009*pits.r+.009*(1.-pool));
     float roughGlare=glare(w,.068);
     float shadow=1.-.893*exp(-sq(w.x/(.16+.023*max(0.,w.z-12.))))*smoothstep(11.8,12.,w.z)*exp(-max(.0,w.z-12.)*.125);
     c=mix(c*(.87+.19*slab),ref,wet);
     c+=.042*grit-.033*pool;
     c-=.04*exp(-abs(level-.534)*110.);
     float glint=(.77+.36*pool+.65*grit+.2*runs.g);
     float glitter=smoothstep(.31,.6,grit+pool*.12)*roughGlare;
     c+=climate(vec3(.78,.76,.74),vec3(1.34,.66,.12))*(.242+.758*cut)*(glint*path+.59*glitter);
     c*=mix(1.,.79,smoothstep(.85,2.73,abs(w.x)));
     c*=shadow*(1.-.53*exp(-length((w.xz-vec2(0.,12.))*vec2(2.4,2.1))));
     vec2 nearEdge=dist/max(vec2(.002),fwidth(local.xz));
     float inset=max(.0,min(nearEdge.x,nearEdge.y));
     float splitEdge=exp(-sq(inset)*1.51);
     c*=(.72+.28*ao)*(1.-.48*splitEdge);
     c*=1.-chip*(.11+.41*flake+.18*reliefMap.r)-.52*reliefMap.b;
     c+=sunny*(.087+.16*flake+.096*cut)*exp(-abs(nearEdge.y-1.21)*1.24);
     c+=sunny*exp(-abs(nearEdge.x-1.85)*1.17)*(.154+.19*path)*(.67+.61*pits.g)*step(0.,local.x);
   }
 #endif
 c=extinction(c,w,1.);
 #if defined(STEPS) || defined(WALL) || defined(POST)
   float spray=(1.-smoothstep(.05,3.6,w.y+.42*(stone.a-.5)))*(.08+.47*smoothstep(33.,66.,distance(w,eye)));
   c=mix(c,air()+vec3(.11,.14,.12),spray);
 #endif
 if(mode>.5)c=extinction(vec3(.82,.785,.715)*occl*(.65+.42*light+.15*N.y+.04*N.z),w,.51);
 if(mode>1.5)c=vec3(.595,.62,.645)*(.61+.39*ao);
 gl_FragColor=vec4(tone(c),1.);
}`
const waterFrag =
  reflect +
  `
varying vec3 w;
void main(){
 vec3 view=normalize(eye-w);
 float distanceToEye=distance(eye,w);
 float farFade=smoothstep(.005,.17,view.y);
 // Opposing wind and swell. Narrow capillary waves walk across the longer
 // bands, breaking the verticals in the reflected arch into small steps.
 vec2 xz=w.xz;
 vec2 p=xz*vec2(.093,.427);
 vec4 a=field(p+vec2(.009,.049)*clock);
 vec4 b=field(p*vec2(.64,.42)-vec2(.018,.034)*clock);
 vec4 f=field(xz*vec2(.214,1.32)+.043*(b.ar-.5)+clock*vec2(-.021,.132));
 vec4 shimmer=field(xz*vec2(.69,2.98)+.074*(a.ar-.5)+clock*vec2(.06,-.14));
 vec2 ripple=(a.ra+b.ra-1.)*.54+(f.ra-.5)*.54+(a.gg-.5)*.25+(shimmer.ar-.5)*.57;
 float face=ripple.y+.18*(b.g-.5);
 float channel=abs(w.x)-2.775;
 float shelter=smoothstep(0.,3.8,abs(channel))*smoothstep(1.2,11.,w.z);
 vec2 uv=mirrorUV(w)+ripple*vec2(.0058,.084)*(.18+.82*farFade)*(.55+.45*shelter);
 vec3 ref=texture2D(reflection,clamp(uv,.001,.999)).rgb;
 float fres=.18+.78*pow(1.-view.y,2.28);
 vec3 sea=climate(vec3(.077,.129,.154),vec3(.079,.048,.038));
 vec3 c=mix(sea,ref*vec3(1.,.956,.944),fres);
 c+=.037*(a.g-.5)+.042*(f.r-.5)+.041*(shimmer.a-.5);
 c*=.76+.105*shelter;
 vec3 aurum=climate(vec3(.81,.835,.863),vec3(1.,.511,.134));
 float crest=smoothstep(.09,.45,face);
 float silver=smoothstep(.234,.49,face+.152*(shimmer.r-.5));
 float spec=glare(w,.124);
 c+=aurum*spec*(.086+.97*crest)*(.25+.95*cut);
 // Thin streaks of glancing sky away from the solar image.
 float streaks=smoothstep(.588,.85,shimmer.r*.48+f.a*.52+.24*(a.g-.5));
 c+=aurum*(.182*streaks+.135*silver)*(.34+.69*farFade);
 c*=1.-.16*smoothstep(.13,.47,-face);
 // Dark shoals of wrack with little gold lips. Large shapes stay anchored
 // on the submerged shoal while the reflected light moves over them.
 vec4 shelf=field(xz*vec2(.081,.156)+vec2(.46,.03));
 vec4 silt=field(xz*vec2(.197,.364)+.031*shelf.ar);
 float bank=smoothstep(.0,3.,channel)*.55+smoothstep(.0,.11,channel)*(1.-smoothstep(.4,1.5,channel))*.37;
 // Resolve the individual fragments with anisotropic screen footprints.
 vec2 footprint=fwidth(xz);
 vec4 fragment=textureLod(noiseTex,xz*vec2(.111,.062)+.006*silt.ra,
                         clamp(log2(39.*length(footprint)),0.,4.4));
 float shoal=.54*shelf.r+.25*silt.a+.17*silt.g+.09*a.r+.14*(shelf.g-.5)+.04*shimmer.a+.05*bank;
 float wrack=shoal+.59*(fragment.g-.5)+.16*(fragment.r-.5)-.09*shimmer.r;
 float nearby=smoothstep(.018,.115,view.y)*smoothstep(.54,.727,shoal);
 float shallow=smoothstep(.67,.764,wrack)*nearby;
 float rim=exp(-sq((wrack-.744)*31.))*nearby;
 vec3 weed=climate(vec3(.086,.122,.124),vec3(.094,.063,.034));
 c=mix(c,weed+vec3(.14,.096,.037)*(fragment.r-.5),shallow*.88);
 c+=aurum*(.091+.34*silver+.62*max(0.,fragment.a-.49))*(rim+.24*shallow);
 // Shelter under the stone, stirred by wavelets parallel to each abutment.
 float along=abs(w.x);
 // Analytic reflection of the raised slab edge. Its projected width
 // follows the eye, including orbit and dive, without another mirror pass.
 float wall=channel*abs(eye.y)/max(.001,along-sign(w.x)*eye.x);
 float lip=1.-smoothstep(${deckHeight}-.04,${deckHeight}+.04,wall+.064*ripple.x);
 c=mix(c,vec3(.067,.057,.064)+.034*f.r,lip*.96*step(.0,w.z)*step(.0,channel));
 float foot=length(vec2(max(0.,abs(along-11.8)-3.56),max(0.,w.z-3.48)));
 c*=1.-.53*(1.-smoothstep(.0,2.5,channel))*smoothstep(-.18,.18,w.z);
 float shore=min(abs(channel)+max(0.,-w.z),foot+max(0.,-w.z-1.1));
 c*=1.-.68*exp(-shore*1.18);
 c+=aurum*(.057+.41*crest)*exp(-abs(shore-.126-.082*a.r)*24.);
 float post=length(vec2(along-21.87,w.z-13.75));
 float ring=fract(post*2.3-.185*clock+.15*f.a);
 c*=1.-.54*exp(-sq(post/.39));
 c+=aurum*.124*exp(-sq((ring-.28)*7.))*exp(-sq(post*.98));
 c=mix(air(),c,exp(-(.00066+.0206*mist*mist)*max(0.,distanceToEye-26.)));
 c+=vec3(.035,.031,.026)*sunset*exp(-sq((distanceToEye-43.)/7.));
 if(mode>.5)c=mix(vec3(.61,.595,.575),ref,.43);
 if(mode>1.5)c=vec3(.072,.085,.107)+ref*.18;
 gl_FragColor=vec4(tone(mix(air(),c,smoothstep(.0,.027,view.y))),1.);
}`
export function basin(scene, kit) {
  const relief = { value: castSurface() }
  const lens = finishLens(),
    alternate = [],
    mirror = new T.PerspectiveCamera(),
    dst = new T.WebGLRenderTarget(960, 600, { depthBuffer: true })
  uni.reflection.value = dst.texture
  function batch(name, kind, poses, mirrorX = false) {
    let geometry = kit[name].geometry
    if (mirrorX) {
      geometry = geometry.clone().scale(-1, 1, 1)
      const idx = geometry.index.array
      for (let j = 0; j < idx.length; j += 3) [idx[j], idx[j + 1]] = [idx[j + 1], idx[j]]
    }
    const mat = material(stoneVertex, stoneFrag, {
      uniforms: { ...uni, relief },
      vertexColors: true,
      defines: { [kind]: 1 },
    })
    const m = new T.InstancedMesh(geometry, mat, poses.length)
    m.name = name
    poses.forEach(([x, y, z, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1], i) => {
      const s = new T.Object3D()
      s.position.set(x, y, z)
      s.rotation.set(0, ry, rz)
      s.scale.set(sx, sy, sz)
      s.updateMatrix()
      m.setMatrixAt(i, s.matrix)
    })
    scene.add(m)
    alternate.push(m)
    return m
  }
  batch(
    'Wedge',
    'ARCH',
    Array.from({ length: 32 }, (_, i) => [0, 9.5, 0, 0, (tau * (i + 0.5)) / 32]),
  )
  batch('Buttress', 'FOOT', [[0, 0, 0]])
  batch('Buttress', 'FOOT', [[0, 0, 0]], true)
  const walls = [],
    steps = [],
    posts = [],
    floor = []
  for (let i = 0; i < 31; i++) for (let j = -1; j <= 1; j++) floor.push([j * 1.85, deckHeight, 2 * i + 1])
  const pier = batch('Slab', 'PIER', floor)
  for (const k of [-1, 1]) {
    // Receding tide gates break into three progressively lower courses.
    for (let i = 0; i < 13; i++) {
      const r = i < 2 ? 0 : i < 4 ? 1 : i < 7 ? 2 : 3
      walls.push([
        k * (21.7 + r * 1.9),
        -0.32,
        14.1 - i * 8.12,
        -k * Math.PI * 0.5,
        0,
        1,
        0.86 - r * .16 + .038 * Math.cos(i * 2.1),
        1,
      ])
    }
    // Perpendicular landings expose the treads from the central causeway.
    // Reuse the wall casting for a recessed parapet and terrace returns.
    walls.push([k*22.48, -0.24, 14.1, -k*Math.PI/2, 0, 1.15, .98, 1])
    for (let i = 0; i < 3; i++) {
      const x = 18.9 + 2.1 * i, z = 9.3 - 16 * i
      steps.push([x*k, -.12, z, 0, 0, .89, .68-.09*i, 1.13])
      // A tall transverse stair descends toward the pool beside each flight.
      steps.push([(x+.66)*k, -.06, z-1.95, -k*Math.PI/2, 0, .83, 1.21-.16*i, .61])
      walls.push([(x+.48)*k, -.22, z-6.1, 0, 0, .99, .208-.028*i, 1.25])
    }
    walls.push([k*22.25, -.11, 10.19, 0, 0, .11, .37, 2.9])
    posts.push([21.87*k,-.05,13.75,0,0,2.6,1.56,2.6])
  }
  batch('Wall', 'WALL', walls)
  batch('Stair', 'STEPS', steps)
  batch('Post', 'POST', posts)
  const water = new T.Mesh(
    new T.PlaneGeometry(520, 520).rotateX(-Math.PI / 2),
    material(
      `
 varying vec3 w;
 void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      waterFrag,
    ),
  )
  scene.add(water)
  const d = new V(),
    r = new V(),
    u = new V()
  return {
    preparePortrait: lens.preparePortrait,
    resize(w, h) {
      lens.resize(w, h)
      const f = Math.min(0.68, 1300 / Math.max(w, h))
      dst.setSize(Math.ceil(w * f), Math.ceil(h * f))
    },
    draw(renderer, camera, mode) {
      for (const obj of alternate) obj.material.wireframe = mode === 2
      // Planar reflection using a camera reflected across y=0. The stone floor
      // samples it as well as the water, with different microfacet roughness.
      mirror.position.copy(camera.position)
      mirror.position.y *= -1
      d.set(0, 0, -1).applyQuaternion(camera.quaternion)
      d.y *= -1
      u.set(0, 1, 0).applyQuaternion(camera.quaternion)
      u.y *= -1
      mirror.up.copy(u)
      mirror.lookAt(r.copy(mirror.position).add(d))
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.updateMatrixWorld()
      uni.reflectVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      uni.eye.value.copy(camera.position)
      uni.isMirror.value = 1
      // Do not sample from a render target while writing to it.
      uni.reflection.value = null
      water.visible = pier.visible = false
      renderer.setRenderTarget(dst)
      renderer.render(scene, mirror)
      water.visible = pier.visible = true
      uni.isMirror.value = 0
      uni.reflection.value = dst.texture
      lens.draw(renderer, scene, camera)
    },
  }
}
