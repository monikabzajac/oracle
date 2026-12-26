// ORACLE — no external assets beyond the two plates in the public state contract.
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uSize, uView;
uniform float uTime, uBlend, uBall, uOpaque;
uniform sampler2D uWorld0, uVeil0, uWorld1, uVeil1;
uniform vec4 uA0, uB0, uC0, uA1, uB1, uC1;
uniform vec3 uPalette0[5], uPalette1[5];
uniform int uForm0, uForm1;
const float PI = 3.14159265359;
float hash(vec3 p) {
  p = fract(p * .1031); p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
    mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
    mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float luma(vec3 c) { return dot(c,vec3(.2126,.7152,.0722)); }
mat3 orbit(vec2 a) {
  float c=cos(a.x), s=sin(a.x), d=cos(a.y), t=sin(a.y);
  return mat3(c,0,-s, s*t,d,c*t, s*d,-t,c*d);
}
vec2 sphere(vec3 o, vec3 d) {
  float b=dot(o,d), h=b*b-dot(o,o)+1.0;
  if(h<0.0) return vec2(-1);
  return -b+vec2(-1,1)*sqrt(h);
}
vec3 studio(vec3 r) {
  // Finite rectangular emitters on an invisible studio sphere.
  vec2 window=vec2(atan(r.x,r.z),asin(clamp(r.y,-1.0,1.0)));
  vec2 w=abs(window-vec2(-1.51,.39));
  float softbox=(1.0-smoothstep(.038,.085,w.x))*(1.0-smoothstep(.30,.49,w.y));
  softbox *= .83+.17*cos(window.y*5.0);
  vec2 s=abs(window-vec2(.65,-.66));
  float strip=(1.0-smoothstep(.28,.5,s.x))*(1.0-smoothstep(.018,.055,s.y));
  return vec3(.78,.84,.86)*softbox*1.9+vec3(.48,.53,.52)*strip*.24;
}
vec3 palette(float x, vec3 p[5]) {
  float v=clamp(x,0.0,.999)*4.0; int i=int(v);
  return mix(p[i],p[i+1],fract(v));
}
vec3 plate(sampler2D tex, vec2 uv, float blur, float dispersion) {
  vec2 edge=min(uv,1.0-uv);
  float mask=smoothstep(.005,.12,min(edge.x,edge.y));
  vec2 shift=(uv-.5)*dispersion;
  return vec3(textureLod(tex,uv+shift,blur).r,
              textureLod(tex,uv,blur).g,
              textureLod(tex,uv-shift,blur).b)*mask;
}
// Every species is a density field: no screen-space lines or sprites.
float matter(vec3 p, int form, float density, float turbulence, float seed, float time) {
  p += vec3(seed*.071,0,seed*.023);
  vec3 flow=vec3(sin(p.y*3.1+time*.13),sin(p.z*3.7-time*.11),sin(p.x*3.3+time*.09));
  vec3 q=p+flow*(.025+turbulence*.12);
  if(form==0) return 0.0;
  if(form==1) {
    float thread=abs(sin(q.x*17.0+sin(q.y*4.0+time*.07)*2.6+q.z*3.0));
    return exp(-thread*thread*850.0)*(.2+.8*noise(q*5.0))*density;
  }
  if(form==2) {
    vec3 v=sin(q*(9.0+density*5.0));
    float gyroid=dot(v,cos(q.zxy*(9.0+density*5.0)));
    return exp(-abs(gyroid)*85.0)*density*.8;
  }
  if(form==3) {
    vec3 cell=floor(q*4.0), f=fract(q*4.0)-.5;
    float plane=abs(dot(f,normalize(vec3(hash(cell)-.5,.7,hash(cell+7.0)-.5))));
    return exp(-plane*180.0)*(1.0-smoothstep(.14,.48,length(f.xy)))*step(.35,hash(cell+2.0))*density;
  }
  if(form==4) {
    float wave=q.y+.11*sin(q.x*6.0+time*.09)+.07*sin(q.z*9.0-time*.08);
    return exp(-abs(wave+.24)*65.0)*density*.65;
  }
  if(form==5) {
    vec3 cell=floor(q*6.0), f=fract(q*6.0)-.5;
    vec3 offset=vec3(hash(cell),hash(cell+11.0),hash(cell+23.0))-.5;
    float r=length(f-offset*.6);
    return exp(-pow((r-.095)*55.0,2.0))*step(.70,hash(cell+8.0))*density;
  }
  vec3 v=q-vec3(seed*.071,0,seed*.023);
  float radius=length(v.xz*vec2(1.0,1.3));
  float rings=abs(sin(radius*24.0+v.y*3.0+sin(v.y*5.0+time*.05)));
  return exp(-rings*rings*300.0)*exp(-abs(v.y)*9.0)*density*.7;
}
vec3 interior(vec3 entry, vec3 ray, float path, float rim, sampler2D world, sampler2D veil,
              vec4 a, vec4 b, vec4 c, vec3 pal[5], int form) {
  // a: luminosity, contrast, fog, turbulence. b: density, fracture, heat, pulse.
  // c: depth, clarity, seed, hasVeil.
  float time=uTime, seed=c.z;
  float tide=sin(time*(.035+b.w*.045)+seed)*.65+sin(time*.023+seed*2.7)*.35;
  float breath=1.0+tide*b.w*.09;
  float travel=max(.01,(-.57-c.x*.18-entry.z)/min(ray.z,-.01));
  vec3 hit=entry+ray*travel;
  for(int j=0;j<3;j++) {
    float z=-.52-c.x*.19-.20*dot(hit.xy,hit.xy);
    travel=(z-entry.z)/min(ray.z,-.01); hit=entry+ray*travel;
  }
  travel=min(travel,path*.97); hit=entry+ray*travel;
  vec2 uv=hit.xy*(.78+c.x*.12)+.5;
  vec2 flow=vec2(sin(hit.y*6.0+time*.071+seed),cos(hit.x*5.0-time*.053+seed));
  uv+=flow*(a.w*.012+b.z*.0035)*(.6+.4*sin(time*.031+seed));
  vec3 probe=textureLod(world,uv,4.5).rgb;
  // Relief is displaced along the actual refracted view ray.
  uv+=ray.xy*(luma(probe)-.3)*(.02+c.x*.045);
  float fracture=sin(hit.y*19.0+seed+sin(hit.x*9.0));
  uv.x+=smoothstep(.91,1.0,fracture)*b.y*.018;
  float blur=pow(1.0-c.y,2.0)*4.2;
  vec3 color=plate(world,uv,blur,rim*rim*.003);
  color=pow(max(color,vec3(0)),vec3(mix(.82,1.55,a.y)));
  float key=luma(textureLod(world,vec2(.5),12.0).rgb);
  color*=clamp(mix(1.0,.17/max(key,.02),.72),.24,2.1);
  // Light enters from the upper left; the far wall is concave, so it answers from the lower right.
  vec3 wallN=normalize(vec3(hit.xy,-.55));
  float shape=.5+.5*dot(-wallN,normalize(vec3(-.55,.75,.45)));
  color*=mix(1.0,.42+1.05*shape,.35+.55*smoothstep(.12,.5,key));
  color*=mix(.48,2.0,a.x)*breath;
  // Pale, featureless worlds become drifting nacre: folded veils with thickness and faint interference colour.
  float pale=smoothstep(.14,.45,key);
  if(pale>0.0) {
    vec3 m=vec3(hit.xy*1.5,seed)+vec3(0,time*.012,time*.008);
    vec3 warp=vec3(noise(m*1.3),noise(m*1.3+7.7),noise(m*1.3+15.1))-.5;
    float sheet=noise(m*1.6+warp*3.4)*.62+noise(m*3.7+warp*4.5)*.27+noise(m*8.0+warp*5.0)*.11;
    float fold=pow(1.0-abs(sheet*2.0-1.0),3.5);
    vec3 nacre=.5+.5*cos(vec3(0,1.6,3.4)+sheet*13.0+length(hit)*4.0);
    vec3 body=color*(.10+1.55*smoothstep(.28,.74,sheet)+fold*.55)*mix(vec3(1),nacre*.55+.72,.30);
    color=mix(color,body*mix(1.0,.45,smoothstep(.35,1.0,length(hit.xy-vec2(-.12,.16)))),pale*.92);
  }
  // A second curved surface, closer than the world; its motion has a different baseline.
  if(c.w>.5) {
    float vt=(.14-.14*c.x-entry.z)/min(ray.z,-.01);
    vec3 vh=entry+ray*vt;
    vt=(.14-.14*c.x-.24*dot(vh.xy,vh.xy)-entry.z)/min(ray.z,-.01);
    vh=entry+ray*vt;
    vec2 vu=vh.xy*.66+.5+flow*a.w*.007;
    vu+=ray.xy*(luma(textureLod(veil,vu,2.0).rgb)-.25)*c.x*.075;
    vec3 vc=plate(veil,vu,blur*.5+2.9,rim*.003);
    color+=vc*(.10+b.x*.24)*(1.0-.75*smoothstep(.02,.35,luma(color)))*(1.0-smoothstep(.65,1.0,length(vh)))*breath;
  }
  // Midpoint volume integration avoids temporal sampling noise.
  vec3 scattered=vec3(0); float transmission=1.0;
  float stepLength=path/14.0;
  for(int i=0;i<14;i++) {
    float t=(float(i)+.5)*stepLength;
    vec3 p=entry+ray*t;
    float wall=1.0-smoothstep(.60,1.0,length(p));
    vec3 field=p*3.8+vec3(seed,time*.018,-time*.011);
    float n=noise(field)+.35*noise(field*2.17);
    float fog=a.z*(.055+b.x*.15)*smoothstep(.35,.94,n)*wall;
    float material=matter(p,form,b.x,a.w,seed,time)*wall;
    float extinction=(fog+material*.48)*stepLength;
    vec3 tint=palette(.39+n*.28+b.z*.14,pal);
    float near=noise(field+vec3(-.32,.5,.28))+.35*noise((field+vec3(-.32,.5,.28))*2.17);
    float light=.25+pow(max(0.0,1.0-length(p-vec3(-.25,.4,-.4))*.65),2.0);
    light*=clamp(1.0+(n-near)*2.6,.25,2.2);
    scattered+=transmission*tint*(fog*.6+material*.65)*stepLength*light*(.4+a.x)*breath;
    transmission*=exp(-extinction);
  }
  color=color*transmission+scattered;
  color*=mix(vec3(1),normalize(pal[3]+.15)*1.6,b.z*.13);
  return color;
}
vec3 gathered(vec2 uv, float lod) {
  return mix(textureLod(uWorld0,uv,lod).rgb,textureLod(uWorld1,uv,lod).rgb,uBlend);
}
vec3 filmic(vec3 c) {
  c=max(c,vec3(0));
  return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.0,1.0);
}
void main() {
  vec2 q=(2.0*gl_FragCoord.xy-uSize)/min(uSize.x,uSize.y)/uBall;
  q.y-=.06*(1.0-smoothstep(.72,.95,uBall));
  mat3 view=orbit(uView);
  vec3 ro=view*vec3(0,0,4.5), rd=view*normalize(vec3(q,-sqrt(4.5*4.5-1.0)));
  vec2 roots=sphere(ro,rd);
  vec3 pal[5]; for(int i=0;i<5;i++) pal[i]=mix(uPalette0[i],uPalette1[i],uBlend);
  float lum=mix(uA0.x,uA1.x,uBlend);
  // A black polished surface: blurred mirror image, light focused through the ball, contact shadow.
  vec3 mean=gathered(vec2(.5),12.0);
  vec3 glow=mean/max(luma(mean),.012); glow=mix(vec3(1),glow,.8)*(.35+lum)*(.35+min(1.0,luma(mean)*3.0));
  float drop=max(0.0,-q.y-1.0);
  vec2 mirror=vec2(q.x*(1.0-drop*.35),-1.0+drop*2.6);
  float inMirror=1.0-smoothstep(.25,1.05,length(mirror));
  vec3 image=gathered(clamp(mirror*vec2(.56,.62)+.5,0.0,1.0),5.0+drop*5.0);
  vec2 lie=vec2(q.x-.10,(q.y+1.035)*5.2);
  float grain=.86+.14*noise(vec3(q.x*70.0,q.y*260.0,3.0));
  float pool=exp(-dot(lie*vec2(.95,1.0),lie*vec2(.95,1.0))*1.9);
  vec2 focus=vec2(q.x-.17,(q.y+1.055)*9.5);
  float caustic=exp(-pow(abs(length(focus*vec2(1.0,1.25))-.27)*7.5,1.4))*(.55+.45*sin(atan(focus.y,focus.x)*3.0+.6))
              +exp(-dot(focus,focus)*16.0)*1.1;
  float contact=exp(-q.x*q.x*9.0-pow((q.y+1.0)*34.0,2.0));
  vec3 color=(image*inMirror*exp(-drop*7.0)*.55*smoothstep(0.0,.03,drop)*mix(1.0,.22,smoothstep(.1,.5,luma(mean)))+glow*(pool*.022+caustic*.050))*grain*(1.0-contact*.93);
  float alpha=clamp(luma(color)*3.0+contact*.5,0.0,.6)*smoothstep(-1.75,-1.3,q.y);
  vec3 outside=color; float outsideA=alpha;
  if(roots.x>0.0) {
    vec3 entry=ro+rd*roots.x, normal=normalize(entry);
    float facing=max(0.0,dot(-rd,normal));
    float fresnel=.034+.966*pow(1.0-facing,5.0);
    vec3 ray=refract(rd,normal,1.0/1.46);
    float path=-2.0*dot(entry,ray);
    vec3 farPoint=entry+ray*path;
    vec3 exitRay=refract(ray,-normalize(farPoint),1.46);
    // Micro-roughness at the exit wall allows critical-angle darkening near the limb.
    float exitCos=dot(ray,normalize(farPoint));
    float sinExit2=1.46*1.46*(1.0-exitCos*exitCos);
    float tir=1.0-smoothstep(.94,1.005,sinExit2);
    vec3 inner=interior(entry,ray,path,1.0-facing,uWorld0,uVeil0,uA0,uB0,uC0,uPalette0,uForm0);
    if(uBlend>0.0) {
      vec3 next=interior(entry,ray,path,1.0-facing,uWorld1,uVeil1,uA1,uB1,uC1,uPalette1,uForm1);
      inner=mix(inner,next,uBlend);
    }
    float wallFade=smoothstep(.20,.90,facing);
    inner*=wallFade*mix(.12,1.0,tir)*(.58+.42*facing);
    vec3 reflection=studio(reflect(rd,normal))*1.9;
    // Internal bounce: the same window again, small, soft and upside down on the opposite wall.
    vec3 bounced=reflect(ray,-normalize(farPoint));
    vec3 ghost=studio(normalize(vec3(-bounced.x,-bounced.y,abs(bounced.z))*vec3(1.0,1.0,.55)));
    // A solid ball gathers its whole interior into a compressed, reversed band at the limb.
    float band=smoothstep(.62,.30,facing)*smoothstep(.02,.20,facing);
    vec2 back=vec2(.5)-normal.xy*vec2(.34,.34);
    vec3 limb=vec3(gathered(back*1.012,3.6).r,gathered(back,3.6).g,gathered(back*.988,3.6).b);
    float side=.35+.65*pow(.5+.5*cos(atan(normal.y,normal.x)+.85),1.6);
    inner+=limb*band*side*(.55+lum*.7)*mix(1.0,.16,smoothstep(.1,.5,luma(mean)));
    vec3 transmitted=studio(exitRay)*.008;
    color=inner*(1.0-fresnel)+reflection*fresnel+transmitted+ghost*.010*vec3(1.0,.96,.88);
    float angle=atan(normal.y,normal.x);
    float rim=exp(-facing*18.0)*(.015+.34*pow(.5+.5*cos(angle-2.3),7.0)+.15*pow(.5+.5*cos(angle+1.0),12.0));
    rim+=exp(-facing*7.0)*.014*pow(.5+.5*cos(angle-2.4),5.0);
    color+=vec3(.62,.69,.68)*rim;
    // Four stable submillimetre inclusions embedded inside the front wall.
    for(int i=0;i<4;i++) {
      float f=float(i);
      vec3 b=normalize(vec3(sin(f*7.7+1.0)*.7,cos(f*4.9+2.0)*.75,.9))*.985;
      vec3 v=b-entry; float d=length(v-ray*max(0.0,dot(v,ray)));
      float radius=.0018+f*.00045;
      float bubble=exp(-pow((d-radius)*1200.0,2.0));
      color+=vec3(.20,.24,.23)*bubble*.22;
    }
    float scratch=abs(normal.x+.31+.025*sin(normal.y*7.0));
    color+=vec3(.045)*exp(-scratch*6500.0)*(1.0-smoothstep(.48,.65,abs(normal.y-.25)))*(1.0-facing);
    float aa=3.0/min(uSize.x,uSize.y)/uBall;
    alpha=1.0-smoothstep(1.0-aa,1.0,length(q)); color=mix(outside,color,alpha); alpha=max(alpha,outsideA);
  }
  vec3 mapped=pow(filmic(color),vec3(1.0/2.2));
  float dither=(hash(vec3(gl_FragCoord.xy,17.0))-.5)/255.0;
  mapped=max(vec3(0),mapped+vec3(.0105,.0125,.0120)*uOpaque+dither);
  // Premultiplied output keeps the silhouette clean on transparent widget backgrounds.
  outColor=uOpaque>.5?vec4(mapped,1.0):vec4(mapped*alpha,alpha);
}`;

const FORMS = ['none', 'filament', 'lattice', 'shards', 'swell', 'spores', 'rings'];
const PARAMETERS = ['luminosity', 'contrast', 'fog', 'turbulence', 'density', 'fracture', 'heat', 'pulse', 'depth', 'clarity'];

export function validateState(state) {
  if (!state || state.schema !== 1 || typeof state.id !== 'string' || !state.id ||
      typeof state.plates?.world !== 'string' || !state.plates.world ||
      (state.plates.veil != null && typeof state.plates.veil !== 'string')) throw new Error('Invalid Oracle state (schema 1 required)');
  const r = state.render;
  if (!r || !FORMS.includes(r.form) || !Number.isFinite(r.seed) ||
      !Array.isArray(r.palette) || r.palette.length !== 5 ||
      !r.palette.every(c => /^#[0-9a-f]{6}$/i.test(c)) ||
      !PARAMETERS.every(k => Number.isFinite(r[k]) && r[k] >= 0 && r[k] <= 1)) {
    throw new Error('Invalid Oracle render parameters');
  }
  return state;
}

/** baseUrl is the absolute/resolvable directory containing the plate files.
 * renderAt is a neutral-camera, full-resolution deterministic export path.
 * start uses an inertial camera and adaptive resolution. still disables interaction
 * and makes setState immediate. Textures are loaded before a four-second dissolve.
 */
export async function createOracle(canvas, state, {baseUrl = document.baseURI, dprMax = 2, still = false, ball = .72, opaque = true} = {}) {
  validateState(state);
  const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  if (!gl) throw new Error('WebGL2 is unavailable');
  let destroyed = false, running = false, frame = 0, current, next = null;
  let loadVersion = 0, lastTime = 0, transitionStart = 0, clock = 0, previous = 0;
  let scale = 1, average = 16.7, samples = 0, budgetSamples = 0;
  let target = [0, 0], position = [0, 0];
  const disposers = [], pending = new Set();
  const dprCap = Math.max(.5, Math.min(2, Number(dprMax) || 2));
  function shader(type, source) {
    const result = gl.createShader(type); gl.shaderSource(result, source); gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(result); gl.deleteShader(result); throw new Error(`Oracle shader: ${message}`);
    }
    return result;
  }
  const program = gl.createProgram();
  try {
    const vertex = shader(gl.VERTEX_SHADER, VERTEX), fragment = shader(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Oracle link: ${gl.getProgramInfoLog(program)}`);
  } catch (error) { gl.deleteProgram(program); throw error; }
  const vao = gl.createVertexArray();
  const uniforms = new Map();
  const uniform = name => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
    return uniforms.get(name);
  };
  const linear = hex => [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  async function texture(url, signal) {
    let bitmap;
    if (url) {
      const response = await fetch(url, {signal});
      if (!response.ok) throw new Error(`Plate ${response.status}: ${url}`);
      bitmap = await createImageBitmap(await response.blob(), {imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
      if (signal.aborted || destroyed) { bitmap.close(); throw new DOMException('Aborted', 'AbortError'); }
    }
    const tex = gl.createTexture();
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (bitmap) {
        if (Math.max(bitmap.width, bitmap.height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error('Oracle plate exceeds GPU texture limit');
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    } catch (error) { gl.deleteTexture(tex); throw error; }
    finally { bitmap?.close(); }
  }
  function release(bundle) { if (bundle) bundle.textures.forEach(t => gl.deleteTexture(t)); }
  async function load(value, base) {
    validateState(value);
    const snapshot = JSON.parse(JSON.stringify(value));
    const controller = new AbortController(); pending.add(controller);
    try {
      const results = await Promise.allSettled([snapshot.plates.world, snapshot.plates.veil].map(path => texture(path ? new URL(path, new URL(base, document.baseURI)).href : null, controller.signal)));
      const failed = results.find(r => r.status === 'rejected');
      if (failed) {
        results.forEach(r => { if (r.status === 'fulfilled') gl.deleteTexture(r.value); });
        throw failed.reason;
      }
      return {state: snapshot, textures: results.map(r => r.value), palette: snapshot.render.palette.flatMap(linear)};
    } finally { pending.delete(controller); }
  }
  function bind(bundle, index) {
    const r = bundle.state.render;
    bundle.textures.forEach((tex, j) => {
      gl.activeTexture(gl.TEXTURE0 + index * 2 + j); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uniform(`${j ? 'uVeil' : 'uWorld'}${index}`), index * 2 + j);
    });
    gl.uniform4f(uniform(`uA${index}`), r.luminosity, r.contrast, r.fog, r.turbulence);
    gl.uniform4f(uniform(`uB${index}`), r.density, r.fracture, r.heat, r.pulse);
    gl.uniform4f(uniform(`uC${index}`), r.depth, r.clarity, ((r.seed % 65521) + 65521) % 65521 / 97, bundle.state.plates.veil ? 1 : 0);
    gl.uniform3fv(uniform(`uPalette${index}[0]`), bundle.palette);
    gl.uniform1i(uniform(`uForm${index}`), FORMS.indexOf(r.form));
  }
  function size(resolution = scale) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(dprCap, window.devicePixelRatio || 1) * resolution;
    const width = Math.max(1, Math.round(rect.width * dpr)), height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
  }
  function draw(time, view) {
    if (destroyed || gl.isContextLost() || !current) return;
    lastTime = time;
    let blend = next ? Math.max(0, Math.min(1, (time - transitionStart) / 4)) : 0;
    if (blend >= 1) { release(current); current = next; next = null; blend = 0; }
    blend = blend * blend * (3 - 2 * blend);
    gl.useProgram(program); gl.bindVertexArray(vao);
    bind(current, 0); bind(next || current, 1);
    gl.uniform2f(uniform('uSize'), canvas.width, canvas.height);
    gl.uniform2f(uniform('uView'), view[0], view[1]);
    gl.uniform1f(uniform('uTime'), time); gl.uniform1f(uniform('uBall'), ball); gl.uniform1f(uniform('uOpaque'), opaque ? 1 : 0); gl.uniform1f(uniform('uBlend'), blend);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function renderAt(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('renderAt requires finite seconds');
    size(1); draw(seconds, [0, 0]);
  }
  function tick(now) {
    if (!running || destroyed) return;
    const elapsed = previous ? now - previous : 16.7; previous = now;
    const dt = Math.min(elapsed, 80) / 1000; clock += dt;
    const inertia = 1 - Math.exp(-dt * 3);
    position = position.map((p, i) => p + (target[i] - p) * inertia);
    average = average * .95 + Math.min(elapsed, 150) * .05; samples++; budgetSamples++;
    if (samples > 90 && budgetSamples > 90) {
      const before = scale;
      if (average > 21) scale = Math.max(.45, scale * .86);
      else if (average < 17.4 && scale < 1) scale = Math.min(1, scale + .04);
      if (scale !== before) size();
      budgetSamples = 0;
    }
    draw(clock, position); frame = requestAnimationFrame(tick);
  }
  function start() {
    if (destroyed || running || gl.isContextLost() || still) return;
    running = true; previous = 0; clock = lastTime; size(); frame = requestAnimationFrame(tick);
  }
  function stop() { running = false; cancelAnimationFrame(frame); previous = 0; }
  async function setState(value, base = baseUrl) {
    if (destroyed) throw new Error('Oracle has been destroyed');
    const version = ++loadVersion;
    for (const controller of pending) controller.abort();
    const loaded = await load(value, base);
    if (destroyed || version !== loadVersion) { release(loaded); return; }
    baseUrl = base;
    if (still) { release(current); release(next); next = null; current = loaded; }
    else {
      // Rebase rapid updates to the state currently contributing most to the image.
      if (next) {
        if (lastTime - transitionStart >= 2) { release(current); current = next; }
        else release(next);
      }
      next = loaded; transitionStart = lastTime;
    }
  }
  function resize() { if (!destroyed) { size(still ? 1 : scale); draw(lastTime, still ? [0, 0] : position); } }
  function listen(object, event, fn, options) {
    object.addEventListener(event, fn, options); disposers.push(() => object.removeEventListener(event, fn, options));
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); ++loadVersion;
    pending.forEach(c => c.abort()); disposers.forEach(fn => fn());
    release(current); release(next); gl.deleteVertexArray(vao); gl.deleteProgram(program);
  }
  try { current = await load(state, baseUrl); }
  catch (error) { destroy(); throw error; }
  if (!still) {
    listen(canvas, 'pointermove', event => {
      const rect = canvas.getBoundingClientRect();
      target = [((event.clientX - rect.left) / rect.width - .5) * .10, ((event.clientY - rect.top) / rect.height - .5) * .075];
    }, {passive: true});
    listen(canvas, 'pointerleave', () => { target = [0, 0]; });
    listen(window, 'deviceorientation', event => {
      if (event.gamma != null && event.beta != null) target = [Math.max(-.05, Math.min(.05, event.gamma * .0016)), Math.max(-.04, Math.min(.04, (event.beta - 35) * .0012))];
    }, {passive: true});
  }
  listen(canvas, 'webglcontextlost', event => { event.preventDefault(); stop(); });
  size(1);
  return {renderAt, start, stop, setState, resize, destroy};
}
