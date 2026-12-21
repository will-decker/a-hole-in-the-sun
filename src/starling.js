import * as T from 'three'
import { V, material, uni } from './common.js'

// Both the sunlight pass and main pass use this deformation. The elbow drives
// the stroke. The wrist lags, then pronates into the upstroke. The tail fans.
const pose = `
uniform float beatTime;
varying vec3 w,n,local,pigment;
varying vec2 st;
#ifdef IRIS
 varying vec3 ocularAxis,ocularRight;
#endif
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void main(){
 vec3 p=position;
 vec3 N=normal;
 #ifdef WING
   float t=beatTime, span=abs(p.z), side=sign(p.z);
   float wrist=smoothstep(.145,.36,span);
   float tip=smoothstep(.286,.49,span);
   float load=cos(t-.43);
   float sweep=(.04+.123*max(0.,load)+.037*sin(t))*wrist*side;
   float flex=side*wrist*(.36*load+.081*sin(t-1.08)+.076);
   float twist=wrist*(.22*load-.077)+tip*.052*sin(t*2.55+p.x*27.);
   vec3 pivot=vec3(.038,.008,.185*side);
   p-=pivot;
   p.xy=turn(twist)*p.xy; N.xy=turn(twist)*N.xy;
   p.xz=turn(sweep)*p.xz; N.xz=turn(sweep)*N.xz;
   p.yz=turn(flex)*p.yz; N.yz=turn(flex)*N.yz;
   p+=pivot;
   // Integrate a circular bend from the buried shoulder to the elbow.
   // The root stays planted in the flank. Each rib keeps its full depth
   // and turns with the tangent. The outboard span follows rigidly.
   const float socket=.024, arm=.099, height=.004;
   float stroke=.21+.925*sin(t)+.052*sin(2.*t-.42);
   float reach=clamp(span-socket,0.,arm);
   float bend=stroke*reach/arm;
   float halfBend=.5*bend;
   float chord=reach*(1.-halfBend*halfBend*(.16666667-.00833333*halfBend*halfBend));
   vec2 shoulder=vec2(height,side*socket);
   vec2 center=shoulder+chord*vec2(sin(halfBend),side*cos(halfBend));
   p.yz=center+turn(-side*bend)*(p.yz-shoulder-vec2(0.,side*reach));
   // Inverse-transpose of the compression along the inner radius.
   float cuff=step(socket,span)*(1.-step(socket+arm,span));
   N.z/=max(.29,1.-cuff*(position.y-height)*stroke/arm);
   N.yz=turn(-side*bend)*N.yz;
 #endif
 #ifdef TAIL
   float t=smoothstep(.193,.307,-p.x);
   p.z*=1.+.12*t*sin(beatTime-.7);
   p.y+=.014*t*cos(beatTime-.3);
 #endif
 local=position;
 #ifdef IRIS
   vec3 axis=normalize(vec3(.295,.166,sign(position.z)));
   ocularAxis=normalize(mat3(modelMatrix)*axis);
   ocularRight=normalize(mat3(modelMatrix)*(vec3(1.,0.,0.)-axis.x*axis));
 #endif
 n=normalize(mat3(modelMatrix)*N);
 w=(modelMatrix*vec4(p,1.)).xyz;
 st=vec2(uv.x,1.-uv.y);
 pigment=pow(max(color.rgb,vec3(.0)),vec3(.454545));
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`
const surface = `
varying vec3 w,n,local,pigment;
varying vec2 st;
uniform sampler2D featherDepth;
uniform mat4 featherVP;
uniform vec3 keyDir;
uniform float nearShot,macroStrength;
#ifdef IRIS
 varying vec3 ocularAxis,ocularRight;
 // Shade inside the corneal dome, using the continuous iris UVs. The
 // integer angular periods join smoothly at the back of the polar map.
 vec3 amberIris(vec2 p, vec3 view) {
   float r=length(p);
   float a=atan(p.y,p.x)*.159154943;
   float pixel=max(.001,fwidth(r));
   vec4 mottle=field(p*.116);
   vec4 band=field(vec2(a,r*.061));
   float twist=(band.r-.5)*.018+.023*(mottle.r-.5)+.009*(r-.7);
   vec4 fibers=field(vec2(a+twist*.45,r*.051));
   vec4 strands=field(vec2(3.*a+twist+.004*fibers.r,r*.115));
   vec4 knots=field(vec2(5.*a+.007*strands.r,r*.47));
   float fold=.605+.055*(band.r-.5)+.049*(fibers.r-.5)+.018*(strands.g-.5);
   float groove=r-fold;
   float furrow=exp(-sq(groove/.015))*(.22+.78*knots.g);
   float thread=.35*strands.r+.28*strands.g+.20*fibers.g+.17*knots.g;
   float copper=smoothstep(.25,.73,thread+.28*(band.r-.5)+.19*(mottle.r-.5));
   float amber=smoothstep(.48,.77,thread+.25*(fibers.r-.5)+.124*knots.g);
   vec3 iris=mix(vec3(.186,.069,.034),vec3(.68,.306,.101),copper);
   iris=mix(iris,vec3(.934,.62,.272),amber*.83);
   iris+=vec3(.208,.113,.031)*exp(-sq((groove+.024)/.047))*(.55+knots.g);
   iris*=1.-.38*furrow;
   iris*=.76+.24*smoothstep(-.5,.41,p.x-p.y);
   iris*=1.-.93*smoothstep(.697,.865,r+.053*(band.r-.5)+.014*knots.g);
   iris*=.87+.20*strands.g+.19*(knots.g-.5);
   float pupil=.54+.007*(fibers.r-.5)+.003*(knots.g-.5);
   float edge=smoothstep(pupil-pixel,pupil+.015+pixel,r);
   vec3 c=mix(vec3(.009,.008,.014),iris,edge);
   c+=vec3(.18,.096,.021)*exp(-sq((r-pupil-.021)/.014))*(.26+strands.g);
   // Reconstruct a smooth cornea across the mesh's concentric rings.
   // The iris stays planted while the reflected sky slides over it.
   vec3 Z=normalize(ocularAxis),X=normalize(ocularRight);
   vec3 Y=normalize(cross(Z,X))*sign(local.z);
   vec3 dome=normalize(Z*sqrt(max(.015,1.-.735*r*r))+.857*(p.x*X+p.y*Y));
   vec3 ray=reflect(-view,dome);
   float fresnel=pow(1.-sat(dot(dome,view)),2.);
   float horizon=ray.y+.048+.089*mottle.r+.018*mottle.g;
   float vapor=exp(-sq(horizon/.14));
   float sheen=smoothstep(-.04,.23,horizon);
   c+=vec3(.107,.152,.218)*sheen*(.54+.72*fresnel);
   c+=vec3(.173,.091,.057)*vapor*(.35+.29*mottle.g);
   // Place the reflected sun at the optical center for the match cut.
   // Its direction stays fixed as the starling banks away.
   vec3 aim=normalize(vec3(.27,-.03,.96));
   vec3 east=normalize(cross(vec3(0.,1.,0.),aim));
   vec2 env=vec2(dot(ray,east),dot(ray,cross(aim,east)));
   float dist=length(env);
   float gate=smoothstep(.71,.85,dot(ray,aim));
   float arch=exp(-sq((dist-.345)/.029));
   float sunlit=1.-smoothstep(.215,.237,dist);
   float gap=1.-smoothstep(.013,.061,abs(env.y-.398*env.x+.041*(mottle.g-.5)));
   float cloud=1.-smoothstep(.154,.204,dist+.064*(mottle.g-.5));
   c+=vec3(1.,.582,.245)*gate*(.062*arch+.18*sunlit*(1.-cloud)+.54*gap*cloud);
   c+=vec3(.29,.185,.133)*gate*exp(-sq(dist/.235));
   // Resolve highlights optically on the dome for this lens. The three
   // tiny sculpted highlights take over again as the camera pulls out.
   vec2 flare=(p-vec2(.254,.325))*.97+env*.017;
   flare.y+=.18*flare.x;
   float bead=length(flare*vec2(.84,1.12));
   float spot=exp(-sq(bead/.049))+.125*exp(-sq(bead/.108));
   float fleck=exp(-sq(length(p-vec2(.376,.225))/.019));
   c+=vec3(.81,.79,.715)*(spot+.69*fleck);
   c+=vec3(.39,.51,.63)*pow(sat(dot(ray,normalize(vec3(-.21,.53,.87)))),147.);
   c+=vec3(.19,.27,.34)*pow(sat(dot(ray,normalize(vec3(-.32,.45,.86)))),600.);
   c+=vec3(.137,.18,.198)*exp(-sq(length((p+vec2(.376,.344))*vec2(.69,1.2))/.024));
   // Keep a dark, wet line against the lids.
   return c*(1.-.76*smoothstep(.775,.878,r));
 }
#endif
float sunVisibility(vec3 N){
  vec3 sc=(featherVP*vec4(w,1.)).xyz*.5+.5;
  float z=sc.z-.00019-.00041*(1.-abs(dot(N,keyDir)));
  float result=0.;
  // Small rotated kernel to keep even thin coverts anchored to the vanes.
  vec2 tap=vec2(.000116,.000126);
  for(int i=0;i<8;i++){
    result+=step(z,texture2D(featherDepth,sc.xy+tap).r);
    tap=mat2(-.86,.789,-.789,-.86)*tap;
  }
  return result*.125;
}
float phong(vec3 N, vec3 H, float power){
 return pow(max(.00001,dot(N,H)),power);
}
void main(){
 vec3 V=normalize(cameraPosition-w),N=normalize(n);
 if(!gl_FrontFacing)N=-N;
 vec3 L=keyDir,H=normalize(V+L);
 vec3 R=reflect(-V,N);
 float visibility=sunVisibility(N);
 #ifdef TAIL
   // Diffuse sky fill between the overlapping coverts and tail fan.
   float overlap=smoothstep(.176,.222,-local.x)*(1.-smoothstep(.234,.283,-local.x));
   visibility=mix(visibility,1.,.57*overlap);
 #endif
 float nv=sat(dot(N,V)),nl=dot(N,L);
 float rim=pow(1.-nv,3.1);
 float sky=sat(.47+.53*N.y);
 float light=visibility*sat(.18+.82*nl);
 vec3 gold=climate(vec3(.95,.98,1.),vec3(1.0,.66,.332));
 vec3 top=climate(vec3(.66,.8,.91),vec3(.725,.775,.85));
 vec3 c=pigment*(vec3(.4,.425,.465)+top*sky*.52+gold*light*.73);
 float reflectance=.12*pow(sat(R.y),2.);
 c+=top*(reflectance*.44+.064*rim);
 c+=gold*(.12*phong(N,H,28.)+.155*rim)*visibility;

 #ifdef VANE
   // Each feather has its own coordinates. Separate left and right vanes
   // carry angled barbs off the rachis, with antialiasing at distance.
   float u=st.x*2.-1.,a=abs(u),v=st.y;
   float valid=step(.0,st.x);
   float f=(v-.166*a-.053*a*a+.011*sin(14.*v+3.*a))*
   #ifdef WING
   91.;
   #else
   32.;
   #endif
   float fade=(1.-smoothstep(.17,.86,fwidth(f)))*valid;
   vec4 noise=field(vec2(f*.004,a*.054+v*.051));
   float comb=sin(6.283185*(f+noise.g*.243));
   float fibers=(.53*comb+.84*(noise.g-.5)+.43*sin(2.82*f))*fade;
   float shaft=(1.-smoothstep(.006,.024+fwidth(u),a))*valid*sat(1.-v*.99);
   #ifdef TAIL
     shaft*=1.-.72*overlap;
   #endif
   float contour=(.52+.48*smoothstep(0.,.76,v))*(1.-.25*smoothstep(.73,.992,a));
   float sheen=pow(sat(dot(N,normalize(vec3(.15,1.,.61)))),4.)*.64+sky*.23+.08;
   float shine=sat((.18+.7*sky+.47*light+.42*rim)*(.83+.17*sin(v*3.15)));
   // Angle-dependent bronze, deep violet and bottle green in black plumage.
   float interference=.55+.45*sin(nv*6.7+local.x*28.-local.y*16.+3.28*noise.r);
   vec3 structural=mix(vec3(.16,.071,.21),vec3(.019,.246,.182),interference);
   #ifdef WING
     float saddle=1.-smoothstep(.046,.129,abs(local.z));
     structural*=mix(.61,.85,saddle)*(1.-smoothstep(.113,.418,abs(local.z)));
     vec3 prior=c;
     // Light carried through the pennae and reflected off the water.
     float tips=smoothstep(.135,.47,abs(local.z));
     float transmission=(.3+.7*tips)*(.22+.56*smoothstep(.31,1.,v)+.22*a*a)*valid;
     float fill=sat(.65-.5*N.y+.22*N.z);
     float bevel=smoothstep(.83,1.,max(a,v));
     c+=vec3(.046,.058,.084)*fill*contour;
     c+=mix(gold,vec3(1.,.38,.137),sunset*.52)*transmission*(.094+.175*fill+.048*comb*fade);
     c+=gold*(.068*bevel+.073*shaft)*(.39+.51*fill+.28*visibility);
     c*=.94+.104*smoothstep(.18,.91,v);
     float thru=smoothstep(.09,.39,abs(local.z))*(1.-abs(nl)*.39);
     c+=gold*(.154+.24*rim)*visibility*thru*sat(.48+v);
     c+=vec3(.096,.051,.019)*smoothstep(.59,.98,v)*shine;
     // The shoulder and back share the same dark contour plumage.
     c=mix(c,prior+vec3(.012,.029,.048)*sheen+gold*.039*smoothstep(.73,.96,v),.93*saddle);
   #else
     structural*=.50+.59*smoothstep(-.04,.105,local.x);
     float down=sat(.6-.69*N.y);
     c+=gold*(.015+.082*smoothstep(.71,1.,v)*(.47+.53*noise.r))*down;
     c+=vec3(.012,.029,.048)*sheen;
     c+=vec3(.031,.017,.009)*shine*smoothstep(.7,.97,v);
   #endif
   c*=mix(1.,.54+.55*contour,valid);
   c+=structural*(.27+sheen*.97)*shine*(.49+.51*visibility);
   c*=1.+.33*fibers;
   c+=top*(.026*fibers+.13*shaft)*shine;
   c+=gold*(.14*shaft+.063*fibers)*visibility;
 #endif
 #ifdef BILL
   vec2 horn=vec2(5.*local.x,(local.y+.05*abs(local.z)+.025*local.x)*45.);
   vec4 grain=field(horn+field(horn*.49).aa*.025);
   float abrasion=field(vec2(local.x*186.,local.y*28.)).r;
   c*=.766+.142*grain.g+.215*grain.a+.097*abrasion;
   c*=mix(vec3(.84,.70,.65),vec3(1.,.971,.872),smoothstep(.156,.21,local.x));
   c+=vec3(.13,.069,.023)*smoothstep(.19,.24,local.x)*(1.-nv);
   c+=gold*(.25*phong(N,H,61.)+.08*light);
 #endif
 #ifdef IRIS
   float dark=1.-smoothstep(.11,.43,pigment.r);
   c=pigment*(.72+sky*.57+light*.46);
   c=mix(c,vec3(.011,.008,.015),dark*.8);
   vec2 polar=st-.5;
   float radius=length(polar)*2.;
   float theta=atan(polar.y,polar.x);
   float lacunae=field(vec2(theta*.79577,radius*.31)).r;
   c*=1.+(.23*sin(83.*theta+3.*lacunae)+.42*(lacunae-.5))*(1.-dark)*(1.-smoothstep(.03,.11,fwidth(theta)));
   c+=vec3(.23,.15,.026)*exp(-sq((radius-.58)/.042))*(.26+lacunae);
   c+=vec3(.02,.045,.076)*exp(-sq((radius-.472)/.031))*dark;
   // Curved corneal reflections of the luminous sky, arch and water.
   float horizon=smoothstep(.02,.26,R.y);
   float ring=exp(-sq((length(R.xy-vec2(.18,-.02))-.75)/.042));
   c+=top*horizon*(.112+.26*rim);
   c+=gold*(ring*.162+1.6*phong(N,H,230.)+.18*phong(N,H,29.));
   c+=vec3(.72,.91,1.)*pow(sat(dot(R,normalize(vec3(-.21,.53,.87)))),131.);
   if(macroStrength>.0)c=mix(c,amberIris(polar*2.,V),macroStrength);
 #endif
 #ifdef LIDS
   if(macroStrength>.0) {
     vec2 orbit=(local.xy-vec2(.1347,.0354))/.0096;
     vec4 grain=field(orbit*.172);
     vec4 skin=field(orbit*.49+.027*grain.ra);
     float seam=st.y+.052*(grain.r-.5)+.012*(skin.g-.5);
     float wet=exp(-sq((seam-.193)/(.013+.013*grain.g)));
     float bead=exp(-sq((seam-.282)/.041));
     vec3 lid=c*(.73+.58*(grain.r-.5)+.21*(skin.r-.5)+.16*(skin.g-.5));
     lid+=vec3(.445,.246,.121)*wet*(.12+.47*sky+.38*grain.r);
     lid+=top*(.069*bead+.16*wet)*(.3+.68*skin.r);
     c=mix(c,lid,macroStrength);
   }
 #endif
 #ifdef CATCH
   c=vec3(1.,.983,.868);
 #endif
 c=mix(c*.886,c,nearShot);
 c=extinction(c,w,.48);
 if(mode>.5){
   c=vec3(.784,.763,.715)*(.38+.315*sky+.58*light+.115*rim)*(.71+.29*visibility);
 }
 if(mode>1.5){
   float gleam=.15+.43*light+.18*sky+.3*rim+.17*visibility;
   #ifdef VANE
     gleam+=.23*smoothstep(.77,.99,st.y);
   #endif
   #ifdef IRIS
     gleam+=.39*pigment.r;
   #endif
   c=mix(vec3(.098,.12,.166),vec3(1.,.768,.453),sat(gleam));
 }
 gl_FragColor=vec4(tone(c),1.);
 #ifdef CATCH
   gl_FragColor.a=1.-smoothstep(.0,.31,macroStrength);
 #endif
}`
const black = `void main(){gl_FragColor=vec4(.057,.071,.09,1.);}`
const flags = {
  RoyalL: { WING: 1, VANE: 1 },
  RoyalR: { WING: 1, VANE: 1 },
  StarBill: { BILL: 1 },
  StarEye: { IRIS: 1 },
  StarLids: { LIDS: 1 },
  StarCatch: { CATCH: 1 },
  StarFeathers: { VANE: 1 },
  StarTail: { VANE: 1, TAIL: 1 },
}
export function starling(scene, kit) {
  const N = 2048
  const map = new T.WebGLRenderTarget(N, N, {
    depthTexture: new T.DepthTexture(N, N, T.UnsignedIntType),
  })
  const light = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 7)
  light.layers.set(3)
  Object.assign(uni, {
    beatTime: { value: 0 },
    macroStrength: { value: 0 },
    keyDir: { value: new V(0.63, 0.69, -0.395).normalize() },
    featherVP: { value: new T.Matrix4() },
    featherDepth: { value: map.depthTexture },
  })
  const parts = [],
    templates = new Map()
  const names = Object.keys(kit).filter((n) => n.startsWith('Star') || n.startsWith('Royal'))
  if (!names.includes('RoyalL') || !names.includes('StarBody'))
    throw new Error('Missing starling mesh')
  for (const name of names) {
    const defines = flags[name] || {},
      key = JSON.stringify(defines)
    if (!templates.has(key)) {
      const opts = { vertexColors: true, defines, side: T.DoubleSide }
      const lit = material(
        pose,
        surface,
        defines.CATCH ? { ...opts, transparent: true, depthWrite: false, side: T.FrontSide } : opts,
      )
      const shade = material(pose, black, { ...opts, colorWrite: false })
      const fill = material(pose, black, {
        ...opts,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
      templates.set(key, { lit, shade, fill })
    }
    parts.push({ name, geometry: kit[name].geometry, ...templates.get(key) })
  }
  const active = []
  function attach(group) {
    const pieces = []
    for (const part of parts) {
      const obj = new T.Mesh(part.geometry, part.lit)
      obj.name = part.name
      const shell = new T.Mesh(part.geometry, part.fill)
      shell.renderOrder = -5
      obj.layers.set(3)
      shell.layers.set(3)
      obj.add(shell)
      group.add(obj)
      pieces.push({ part, obj, shell })
    }
    active.push({ group, pieces })
  }
  function direct(s, phase) {
    uni.macroStrength.value = s.macro ?? 0
    uni.beatTime.value = phase
    uni.nearShot.value = s.study ? 1 : 0
    uni.keyDir.value.set(0.62, 0.84, -0.53).normalize()
    for (const { lit } of templates.values()) lit.wireframe = s.mode === 2
    for (const { group, pieces } of active)
      if (group.visible) {
        for (const { shell } of pieces) shell.visible = s.mode === 2
      }
  }
  function shadow(renderer) {
    const entry = active.find((x) => x.group.visible && x.group.scale.x > 0.01)
    if (!entry) return
    const { group, pieces } = entry
    const r = group.scale.x * 0.566
    light.left = light.bottom = -r
    light.top = light.right = r
    light.position.copy(group.position).addScaledVector(uni.keyDir.value, 3)
    light.lookAt(group.position)
    light.updateProjectionMatrix()
    light.updateMatrixWorld()
    uni.featherVP.value.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
    for (const { obj, part, shell } of pieces) {
      obj.material = part.shade
      shell.visible = false
    }
    renderer.setRenderTarget(map)
    renderer.render(scene, light)
    renderer.setRenderTarget(null)
    for (const { obj, part, shell } of pieces) {
      obj.material = part.lit
      shell.visible = part.lit.wireframe
    }
  }
  return { attach, direct, shadow }
}
