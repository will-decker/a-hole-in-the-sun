import * as T from 'three'
import { material, random, tau, sunRadius } from './common.js'
const skyVertex = `
varying vec3 v;
void main(){
 v=position;
 gl_Position=(projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.)).xyww;
}`
const skyFragment = `
varying vec3 v;
void main(){
  vec3 d=normalize(v);
  float e=max(0.,d.y),a=length(d-sun);
  float warm=sunset*sunset;
  const float radius=${sunRadius};
  float apron=exp(-max(0.,a-radius)*5.7);
  float haze=exp(-3.3*a);
  float lit=smoothstep(.018,.15,e);
  float gap=smoothstep(radius-.012,radius+.17,a);
  // The observer looks up through two horizontal layers on the same wind.
  // The higher, faster stream slides past the slowly rolling coastal shelf.
  // Curvature limits the projection at the horizon. All detail travels with
  // its own layer, with a little shear on the margins instead of a crossfade.
  vec2 highWind=vec2(-.0129,.00154)*clock;
  vec2 lowWind=vec2(-.0046,.00112)*clock;
  vec2 upper=d.xz/(.23+e)*vec2(.592,.91)+vec2(.232,.761)+highWind;
  vec4 bank=field(upper*.713);
  vec2 folds=upper+vec2(.123,.084)*(bank.ra-.5);
  vec4 cells=field(folds*2.16+.041*highWind);
  vec4 curl=field(folds*5.34+.157*cells.ar-.195*highWind);
  vec4 fray=field(upper*15.54+curl.ra*.18+.183*highWind);
  float depth=.402*bank.a+.145*bank.r+.226*cells.r+.133*curl.a+
              .059*fray.r+.035*cells.g;
  float y=depth-.471+.056*smoothstep(.24,.44,e);
  float cloud=smoothstep(-.06,.133,y);
  float glint=smoothstep(-.078,.024,y)*(1.-smoothstep(.008,.059,y));
  // Two slightly sunward samples pick out the bright undercut of each bank.
  vec4 litEdge=field(2.16*folds+.041*highWind+vec2(-d.x*.032,-.031));
  vec4 litCurl=field(5.34*folds+.157*cells.ar-.195*highWind+vec2(-d.x*.074,-.063));
  float backlit=smoothstep(-.11,.39,(cells.r-litEdge.r)*.83+(curl.a-litCurl.a)*.46+(fray.r-.5)*.28);
  float cloudWeight=lit*(.27+.73*gap)*smoothstep(.1,.29,e);
  vec3 clearDay=mix(vec3(.898,.914,.919),vec3(.302,.43,.564),smoothstep(.018,.746,e));
  vec3 amber=mix(vec3(.838,.386,.221),vec3(.665,.311,.218),smoothstep(.146,.705,e));
  amber+=vec3(.186,.105,.022)*haze;
  amber+=vec3(.087,.049,.017)*exp(-sq((e-.31)/.155));
  amber+=vec3(.094,.083,.051)*exp(-sq((d.x-.392)/.38)-sq((e-.298)/.216));
  vec3 c=climate(clearDay,amber);
  vec3 shade=climate(vec3(.502,.568,.633),vec3(.433,.226,.226)+vec3(.65,.21,.047)*haze);
  float depthShade=smoothstep(.038,.269,y);
  float coverage=cloud*cloudWeight*(.62+.20*mist);
  c=mix(c,shade,coverage*(.49+.48*depthShade));
  vec3 rim=climate(vec3(.134,.14,.148),vec3(.386,.236,.091));
  float silver=glint*(.25+.83*backlit)+cloud*(backlit-.32)*.54;
  c+=rim*cloudWeight*silver*(.72+.79*haze);
  // The lower deck fans out toward the horizon in thinner, longer bands.
  vec2 shelfUV=d.xz/(.145+e)*vec2(.238,.672)+vec2(.511,.061)+lowWind;
  vec4 lo=field(shelfUV);
  vec4 flake=field(2.11*shelfUV+lo.ar*.112-.13*lowWind);
  vec4 surf=field(4.3*shelfUV+flake.ar*.114+.13*lowWind);
  vec4 scud=field(shelfUV*9.61+.083*surf.ar);
  float billow=.406*lo.a+.19*lo.r+.219*flake.r+.119*surf.r+.066*scud.a;
  float fringe=(flake.r-lo.a)*.151+.046*(surf.r-.5)+.048*(scud.r-.5);
  float shelf=smoothstep(.417,.58,billow);
  float margin=smoothstep(.36,.49,billow)*(1.-smoothstep(.49,.555,billow));
  float band=exp(-sq((e-.146)/.115))*(.19+.81*gap)*smoothstep(.012,.104,e);
  c=mix(c,shade,band*shelf*(.252+.18*billow));
  c+=rim*band*margin*(.17+.23*surf.a)+rim*band*fringe*.91;
  // Fine suspended water above the tide catches the last apricot light.
  c+=climate(vec3(.085),vec3(.088,.038,.013))*apron*(.74+.28*cut);
  c+=vec3(.111,.041,.008)*exp(-max(0.,a-radius)*22.)*(.34+.39*cut)*warm;
  // Broken, grazing light above the solar limb, masked by the same
  // drifting upper wind. Anchor the rays to the sun as the viewer moves.
  vec3 crossSky=normalize(cross(sun,vec3(0.,1.,0.)));
  vec2 radial=vec2(dot(d,crossSky),dot(d,cross(crossSky,sun)));
  vec2 nd=radial/max(.002,length(radial));
  vec4 rays=field(nd*.61+highWind*.69);
  float crack=field(nd*1.46+highWind*.83).a;
  float streak=smoothstep(.42,.76,.53*rays.a+.32*rays.r+.15*crack);
  float scattering=smoothstep(.13,.225,a)*(1.-smoothstep(.24,.83,a))*smoothstep(.018,.14,e);
  c+=vec3(.168,.114,.052)*(streak-.16)*scattering*(.96-.67*cloud)*warm*(.78+.47*cut);
  c=mix(c,air(),.72*mist+.28*(1.-smoothstep(0.,.094,e)));
  float edge=max(.00054,.55*fwidth(a));
  float mask=1.-smoothstep(radius-edge,radius+edge,a);
  vec3 disc=climate(vec3(1.),mix(vec3(1.42,1.06,.41),vec3(1.05,.696,.24),smoothstep(0.,.19,a)));
  disc*=1.-.041*shelf-.014*fray.r*cloudWeight;
  c=mix(c,disc,mask*(1.-.81*mist)*(1.-.26*isMirror));
  if(isMirror>.5)c*=climate(vec3(.91,.94,.96),vec3(.77,.62,.59));
  if(mode>0.)c=mix(vec3(.855,.827,.782),vec3(.402,.44,.48),.42*cloud*lit+e*.64)+haze*.22;
  if(mode>1.5)c=vec3(.066,.081,.102)+vec3(.078,.082,.096)*haze;
  gl_FragColor=vec4(tone(c),1.);
}
`
export function landscape(scene) {
  const vault = new T.Mesh(
    new T.SphereGeometry(100, 48, 24),
    material(skyVertex, skyFragment, { depthWrite: false, side: T.BackSide }),
  )
  vault.frustumCulled = false
  vault.renderOrder = 10
  scene.add(vault)
  const rand = random(846)
  const strata = new T.Group()
  scene.add(strata)
  // Four continuous, irregular ridgelines. Fans of scree catch the last
  // light at the crest and lose contrast in salt haze near the water.
  const terrain = material(
    `
    varying vec3 w;
    varying float summit;
    void main(){
      w=position; summit=uv.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`,
    `
    varying vec3 w;
    varying float summit;
    void main(){
      vec3 N=normalize(cross(dFdx(w),dFdy(w)));
      vec2 st=vec2(w.x+w.z*.53+w.y*.57,w.y*.33);
      float relief=field(st*.132).a;
      float flakes=field(st*.452+relief*.042).r;
      float key=sat(dot(N,normalize(vec3(-sign(w.x),.37,-.72)))*.69+.35*relief+.09*flakes);
      float haze=exp(-(.00412+.019*mist+.002*(1.-sunset))*distance(cameraPosition,w));
      float gradient=.24+.76*smoothstep(-.04,.94,summit);
      vec3 base=climate(vec3(.185,.239,.292),vec3(.141,.069,.090));
      base+=climate(vec3(.31,.33,.372),vec3(.532,.255,.123))*gradient*
       (.15*relief+.08*flakes+key*(.43+.62*relief));
      float low=exp(-max(w.y,0.)*.342);
      vec3 vapor=air()+climate(vec3(.153),vec3(.071,.157,.135))*low;
      float fog=field(vec2(w.x*.016+w.z*.019+clock*.0014,w.y*.071)).a;
      float veil=sat((1.-smoothstep(.0,.76,summit))*(.36+.88*fog));
      vec3 c=mix(vapor,base,haze*1.17*(1.-.43*low)*(1.-veil));
      c+=climate(vec3(.061,.063,.073),vec3(.115,.083,.066))*veil;

      if(mode>.5)c=vec3(.8,.784,.758)-haze*.59*(1.-.49*key);
      if(mode>1.5)c=vec3(.132,.15,.175)-haze*.148;
      gl_FragColor=vec4(tone(c),1.);
    }`,
    { side: T.DoubleSide },
  )
  for (let layer = 0; layer < 4; layer++) {
    const n = 1024,
      bands = 12,
      geo = new T.BufferGeometry()
    const positions = [],
      index = [],
      uv = [],
      ds = 106 + layer * 42
    const noise = new Float32Array(n)
    for (let i = 0; i < 9; i++) {
      const step = 1 << i
      const values = Array.from({ length: n / step }, () => rand() - 0.5)
      for (let j = 0; j < n; j++) {
        const a = Math.floor(j / step)
        noise[j] +=
          T.MathUtils.lerp(values[a], values[(a + 1) % values.length], (j % step) / step) *
          Math.pow(step, 0.675) *
          0.383
      }
    }
    for (let i = 0; i <= n; i++) {
      const angle = (i / n) * tau,
        x = Math.sin(angle)
      const coast = Math.min(1, Math.abs(x) * 2.4)
      // Keep valleys open behind the ring. Vary the distance to each
      // ridge independently so the high orbit sees interlocking spurs.
      const arc = angle + layer * 1.443
      const spur =
        9.8 * Math.sin(3 * arc) +
        6.48 * Math.cos(7 * arc + 0.33) +
        2.83 * Math.sin(17 * arc - 1.6) +
        0.83 * noise[(i + 293) % n]
      const h = Math.max(
        0.46,
        0.52 +
          layer * 1.48 +
          coast * (3.31 + layer * 2.92 + 1.29 * Math.sin(6 * arc)) +
          (noise[i % n] + 0.7) * (0.36 + coast * 0.56),
      )
      for (let k = 0; k <= bands; k++) {
        const v = k / bands,
          j = i * (bands + 1) + k
        const r =
          ds +
          spur -
          (1 - v) * (7 + h * 1.2) +
          0.42 * noise[(i + 2 * k) % n] +
          1.17 * Math.sin(37 * angle + layer)
        const t = angle + (1 - v) * (0.017 * Math.sin(16 * angle + layer) + 0.00061 * noise[i % n])
        const y =
          k === 0
            ? -4
            : Math.max(
                0.08,
                // Fixed rock outcrops break up the silhouette without more vertices.
                (h + 0.46 * coast * (noise[(i + 47) % n] - noise[(i + 42) % n])) *
                  Math.pow(v, 1.15) +
                  v *
                    (1 - v) *
                    (noise[(i + 3 * k) % n] * 1.74 +
                      0.48 * Math.sin(372 * angle + k * 1.64 + noise[i % n])),
              )
        positions.push(r * Math.sin(t), y, -r * Math.cos(t))
        uv.push(i / n, v)
        if (i < n && k < bands)
          index.push(j, j + 1, j + bands + 1, j + 1, j + bands + 2, j + bands + 1)
      }
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(index)
    strata.add(new T.Mesh(geo, terrain))
  }
}
