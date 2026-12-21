import { pointer, press } from './gesture.js'
import { smooth } from './common.js'
import * as T from 'three'
import { uni, sunRadius } from './common.js'

// The basin uses display-referred colors throughout. Preserve the black point
// while bleeding a little amber from the hottest parts of the image into ink.
function cursorMap() {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const pen = c.getContext('2d')
  pen.scale(4, 4)
  pen.fillStyle = '#fffffa'
  pen.strokeStyle = '#180f0e'
  pen.lineWidth = 2.1
  pen.lineJoin = 'round'
  pen.shadowBlur = 10
  pen.shadowOffsetY = 6
  pen.shadowColor = '#100805be'
  pen.beginPath()
  for (const [x, y] of [
    [12, 10],
    [14.2, 43],
    [22, 35.2],
    [28.3, 48.6],
    [34.5, 45.6],
    [28, 32.1],
    [39, 31.1],
  ])
    pen.lineTo(x, y)
  pen.closePath()
  pen.stroke()
  pen.shadowColor = 'transparent'
  pen.fill()
  const map = new T.CanvasTexture(c)
  map.premultiplyAlpha = true
  return map
}
export function finishLens() {
  const mouse = new T.Vector4()
  const cursorPoint = new T.Vector3()
  const resolution = new T.Vector2()

  const film = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const screen = new T.Scene(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  // Render the landscape through a soft aperture while retaining every
  // primary, barb and highlight at full resolution in the tracking shot.
  const far = new T.WebGLRenderTarget(1, 1, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const aperture = new T.Scene()
  const lens = new T.ShaderMaterial({
    uniforms: {
      backgroundMap: { value: far.texture },
      blur: { value: 0 },
      aspect: { value: 1 },
      mode: uni.mode,
    },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    uniform sampler2D backgroundMap;
    uniform float blur,aspect,mode;
    varying vec2 v;
    void main(){
      vec2 delta=vec2(0.,blur);
      vec3 c=vec3(0.);
      for(int i=0;i<16;i++){
        delta=mat2(-.73737,.67549,-.67549,-.73737)*delta;
        vec2 h=delta*sqrt((float(i)+.5)/16.)*vec2(1./aspect,1.);
        vec3 src=textureLod(backgroundMap,v+h,2.35).rgb;
        c+=src*src*src;
      }
      c=pow(c/16.,vec3(.333333));
      if(mode>1.5)c*=.69;
      gl_FragColor=vec4(c,1.);
    }`,
    depthTest: false,
    depthWrite: false,
  })
  aperture.add(new T.Mesh(new T.PlaneGeometry(2, 2), lens))
  // Gather only exposed sunlight. The near camera and off-axis views can
  // put the sun behind the ring. Use the resolved scene as the occluder.
  const shaftMap = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const lightScreen = new T.Scene(),
    projected = new T.Vector3(),
    center = new T.Vector2()
  const scatter = new T.ShaderMaterial({
    uniforms: {
      film: { value: film.texture },
      center: { value: center },
      scale: { value: new T.Vector2() },
      mip: { value: 0 },
    },
    vertexShader: lens.vertexShader,
    fragmentShader: `
      varying vec2 v;
      uniform sampler2D film;
      uniform float mip;
      uniform vec2 center,scale;
      void main(){
        float dist=length((v-center)*scale);
        float sum=0.;
        if(dist<3.1){
          vec2 delta=(center-v)*.947;
          // Stratified integration through the bright gap. Use a wider
          // sample footprint as the cone of light expands.
          float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          for(int i=0;i<36;i++){
            float t=(float(i)+seed)/36.;
            vec2 uv=v+t*delta;
            vec3 c=textureLod(film,uv,mip+1.27*t).rgb;
            float sun=smoothstep(.566,.871,c.g)*smoothstep(.83,.995,c.r);
            float gate=1.-smoothstep(.87,1.08,dist*(1.-.947*t));
            sum+=sun*gate;
          }
        }
        sum*=1.-smoothstep(1.05,3.1,dist);
        gl_FragColor=vec4(vec3(sum/36.),1.);
      }`,
    depthTest: false,
    depthWrite: false,
  })
  lightScreen.add(new T.Mesh(new T.PlaneGeometry(2, 2), scatter))
  const m = new T.ShaderMaterial({
    uniforms: {
      sceneMap: { value: film.texture },
      shafts: { value: shaftMap.texture },
      arrow: { value: cursorMap() },
      mouse: { value: mouse },
      resolution: { value: resolution },
      filmTime: uni.filmTime,
      strength: { value: 0 },
      mode: uni.mode,
      sunset: uni.sunset,
      mist: uni.mist,
      lod: { value: 0 },
    },
    vertexShader: `
    varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    uniform sampler2D sceneMap,shafts,arrow;
    uniform vec4 mouse;
    uniform vec2 resolution;
    uniform float filmTime;
    uniform float strength;
    uniform float mode,sunset,mist,lod;
    varying vec2 v;
    void main(){
      vec3 src=textureLod(sceneMap,v,0.).rgb;
      vec3 close=textureLod(sceneMap,v,2.2+lod).rgb;
      vec3 mid=textureLod(sceneMap,v,4.13+lod).rgb;
      vec3 broad=textureLod(sceneMap,v,5.76+lod).rgb;
      vec2 edge=v-.5;
      float vignette=dot(edge,edge);
      vec3 c=src;
      if(mode<.5){
        float glow=.33*smoothstep(.59,.985,close.g)+.42*smoothstep(.545,.96,mid.g)+.25*smoothstep(.49,.95,broad.g);
        c=mix(c,close,.034);
        c=(c-.365)*1.065+.365;
        c+=vec3(.012,.012,.016);
        c+=vec3(.57,.231,.045)*glow*(1.+.39*strength)*(1.-c*.76)*sunset*(1.-mist*.93);
        c+=vec3(.027,.022,.017)*smoothstep(.6,.97,broad.r)*(1.-smoothstep(.01,.21,c.g));
        c-=vec3(.026,.016,.009)*(1.-smoothstep(.0,.326,v.y));
        if(strength>.0){
          float sunbeam=texture2D(shafts,v).r;
          c+=vec3(1.,.49,.151)*sunbeam*strength*(1.-.63*src);
        }
        c*=1.-.355*vignette;
      }
      // Only optical motion at the edges of the dive gets a short
      // shutter trail. Keep the center of the opening in focus.
      if (filmTime>2.45 && filmTime<4.35) {
        float velocity=smoothstep(2.45,3.99,filmTime);
        float edgeAmount=smoothstep(.085,.49,length(edge));
        vec3 sweep=vec3(0.);
        for(int i=0;i<10;i++){
          float dt=(float(i)-4.5)/9.;
          sweep+=textureLod(sceneMap,v-edge*(.087*velocity*dt),velocity*1.3).rgb;
        }
        c+=.84*velocity*edgeAmount*(sweep*.1-src);
        c+=vec3(.143,.079,.032)*smoothstep(4.09,4.35,filmTime)*(1.-.68*c);
      }
      if (filmTime>=4.35 && filmTime<5.84) {
        // The tiny focal plane holds the iris, then travels over the
        // surrounding plumage as the lens moves away from the bird.
        float focal=1.-smoothstep(4.84,5.83,filmTime);
        float r=length(edge*resolution/min(resolution.x,resolution.y));
        float outer=smoothstep(.312*focal,.747*focal+.05,r);
        float blur=focal*outer;
        if(blur>.013){
          vec3 bokeh=vec3(0.);
          vec2 q=vec2(1.,0.);
          float size=blur*.012*min(resolution.x,resolution.y);
          for(int i=0;i<13;i++){
            q=mat2(-.73737,.67549,-.67549,-.73737)*q;
            vec2 dir=sqrt((float(i)+.5)/13.)*q;
            vec3 tap=textureLod(sceneMap,v+dir*size/resolution,max(0.,log2(size*.43))).rgb;
            bokeh+=tap*tap;
          }
          c+=smoothstep(.02,.23,blur)*.974*(sqrt(bokeh/13.)-src);
        }
      }
      if(mouse.z>.0){
        vec2 uv=(v-mouse.xy)*resolution/vec2(mouse.w,-mouse.w);
        float k=clamp((filmTime-1.05)/.42,0.,1.);
        float circle=abs(length(uv)-(8.+31.*(1.-(1.-k)*(1.-k))));
        float alpha=smoothstep(0.,.068,k)*(1.-smoothstep(.12,1.,k));
        c=mix(c,vec3(.041,.019,.009),alpha*(1.-smoothstep(1.,3.5,circle))*.44);
        c=mix(c,vec3(1.,.985,.91),alpha*(1.-smoothstep(.67,1.67,circle))*.925);
        vec2 pos=(uv+vec2(12.,10.))/64.;
        if(all(greaterThan(pos,vec2(0.))) && all(lessThan(pos,vec2(1.)))){
          vec4 arrowColor=textureLod(arrow,vec2(pos.x,1.-pos.y),max(0.,log2(4./mouse.w)));
          c=c*(1.-mouse.z*arrowColor.a)+arrowColor.rgb*mouse.z;
        }
      }
      gl_FragColor=vec4(c,1.);
    }`,
    depthTest: false,
    depthWrite: false,
  })
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), m))
  return {
    // Allocate the portrait pass and compile its shader after first paint.
    // Only touch the offscreen buffers, never the canvas or the camera.
    preparePortrait(renderer, scene, preview) {
      const previous = renderer.getRenderTarget()
      renderer.setRenderTarget(far)
      renderer.clear()
      renderer.setRenderTarget(film)
      renderer.render(aperture, flat)
      preview.layers.set(3)
      renderer.render(scene, preview)
      renderer.setRenderTarget(previous)
    },
    resize(w, h) {
      resolution.set(w, h)
      far.setSize(Math.ceil(w * 0.38), Math.ceil(h * 0.38))
      lens.uniforms.aspect.value = w / h
      shaftMap.setSize(Math.ceil(w * 0.32), Math.ceil(h * 0.32))
      scatter.uniforms.mip.value = Math.max(0.72, 1.08 + Math.log2(Math.max(w, h) / 1600))
      film.setSize(Math.round(w), Math.round(h))
      m.uniforms.lod.value = Math.log2(Math.max(w, h) / 1650)
    },
    draw(renderer, scene, camera) {
      const t = uni.filmTime.value
      mouse.z = 0
      if (t > 0 && t < 2.16) {
        const p = pointer(t)
        cursorPoint.set(p.x, 11.91 + p.y, -12).project(camera)
        const squeeze =
          1 -
          0.21 *
            smooth(press - 0.06, press + 0.025, t) *
            (1 - smooth(press + 0.025, press + 0.142, t))
        const scale =
          ((camera.aspect < 1 ? 1.345 : 1.05) * Math.min(resolution.x, resolution.y)) / 1080
        mouse.set(0.5 + cursorPoint.x * 0.5, 0.5 + cursorPoint.y * 0.5, p.opacity, scale * squeeze)
      }

      if (uni.nearShot.value) {
        camera.layers.set(0)
        renderer.setRenderTarget(far)
        renderer.render(scene, camera)
        lens.uniforms.blur.value = Math.min(0.056, 0.013 + 0.39 / camera.fov)
        renderer.setRenderTarget(film)
        renderer.render(aperture, flat)
        renderer.autoClear = false
        camera.layers.set(3)
        renderer.render(scene, camera)
        camera.layers.enable(0)
        renderer.autoClear = true
      } else {
        renderer.setRenderTarget(film)
        renderer.render(scene, camera)
      }
      m.uniforms.strength.value = 0
      if (
        !uni.nearShot.value &&
        !uni.mode.value &&
        uni.sunset.value > 0.02 &&
        uni.mist.value < 0.96
      ) {
        projected.copy(uni.sun.value).transformDirection(camera.matrixWorldInverse)
        if (projected.z < -0.24) {
          const depth = -projected.z
          projected.applyMatrix4(camera.projectionMatrix)
          center.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5)
          const inv = (2 * depth) / sunRadius
          scatter.uniforms.scale.value.set(
            inv / camera.projectionMatrix.elements[0],
            inv / camera.projectionMatrix.elements[5],
          )
          m.uniforms.strength.value =
            uni.sunset.value ** 2 * (1 - uni.mist.value) * (0.17 + 0.49 * uni.cut.value)
          renderer.setRenderTarget(shaftMap)
          renderer.render(lightScreen, flat)
        }
      }
      renderer.setRenderTarget(null)
      renderer.render(screen, flat)
    },
  }
}
