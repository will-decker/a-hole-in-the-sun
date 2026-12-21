import * as T from 'three'
// Shared angular extent for the solar disc and its screen-space shafts.
export const sunRadius = 0.154
export const deckHeight = 0.4
// Layer 0 is shared. The mirror needs only the distant flock silhouette.
export const mirrorLayer = 1,
  plumageLayer = 2
export const V = T.Vector3,
  tau = 2 * Math.PI,
  mix = (a, b, t) => a + (b - a) * t,
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b)),
  smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
// A periodic, band-limited texture. Channels store the full spectrum, fine
// aggregate, unfiltered grit, and an independent low-frequency field.
export function grain() {
  const n = 512,
    a = new Float32Array(n * n * 4),
    bytes = new Uint8Array(a.length),
    r = random(5678)
  function octave(cells, chan, amp) {
    const noise = Float32Array.from({ length: cells * cells }, () => r() - 0.5)
    for (let j = 0; j < n; j++) {
      const y = (j * cells) / n,
        row = Math.floor(y) * cells,
        next = (row + cells) % noise.length,
        fy = smooth(0, 1, y % 1)
      for (let i = 0; i < n; i++) {
        const x = (i * cells) / n,
          x1 = Math.floor(x),
          x2 = (x1 + 1) % cells,
          fx = smooth(0, 1, x % 1)
        a[(j * n + i) * 4 + chan] +=
          amp *
          mix(
            mix(noise[row + x1], noise[row + x2], fx),
            mix(noise[next + x1], noise[next + x2], fx),
            fy,
          )
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    octave(4 << i, 0, 0.75 * Math.pow(0.59, i))
    octave(4 << i, 3, 0.8 * Math.pow(0.53, i))
    if (i > 3) octave(4 << i, 1, 0.77 * Math.pow(0.76, i - 4))
  }
  for (let i = 0; i < a.length; i++) bytes[i] = i % 4 === 2 ? r() * 255 : clamp(a[i] + 0.5) * 255
  const tex = new T.DataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}
export const uni = {
  nearShot: { value: 0 },
  filmTime: { value: -1 },
  clock: { value: 0 },
  sunset: { value: 1 },
  mist: { value: 0.12 },
  cut: { value: 0 },
  mode: { value: 0 },
  sun: { value: new V() },
  noiseTex: { value: grain() },
  isMirror: { value: 0 },
  reflection: { value: null },
  reflectVP: { value: new T.Matrix4() },
  eye: { value: new V() },
}
export const common = `
uniform float clock,sunset,mist,cut,mode,isMirror;
uniform vec3 sun,eye;
uniform sampler2D noiseTex;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
vec4 field(vec2 p){return texture2D(noiseTex,p);}
float speckle(){return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;}
vec3 tone(vec3 c){return c+speckle()*.023;}
vec3 climate(vec3 cool, vec3 ember){
  return mix(cool,ember,sunset);
}
vec3 air(){
  return mix(climate(vec3(.73,.769,.789),vec3(.863,.437,.245)),vec3(.79,.797,.794),mist*.72);
}
vec3 extinction(vec3 base, vec3 p,float k){
  float d=distance(cameraPosition,p);
  float f=.0014+.024*mist*mist+.0018*(1.-sunset);
  float vapor=exp(-max(0.,p.y)*.44)*smoothstep(14.,69.,d);
  vec3 haze=mix(air(),climate(vec3(.92,.938,.95),vec3(1.,.762,.546)),vapor*.55);
  return mix(haze,base,exp(-k*(f*d+vapor*(1.37+mist))));
}
`
export const material = (vertexShader, fragmentShader, opts = {}) =>
  new T.ShaderMaterial({
    uniforms: uni,
    vertexShader,
    fragmentShader: common + fragmentShader,
    ...opts,
  })
