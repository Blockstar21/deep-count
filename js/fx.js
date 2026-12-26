// The light and air of the park, shared by everything in it: soft shadows that spread with distance, fog you can see
// light moving through, surface detail, ripples of light off the water, the river's mirror, floodlight beams and glow.
import { T, clamp } from './geo.js'; import { LOOK, look } from './detail.js';
export const SUN = new T.Vector3(-.74, .40, .30).normalize();
export const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);} float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}`;
const v3 = v => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`; export const SUNG = v3(SUN);
// bright, wandering threads of sunlight bent by small waves
export const CAUSTIC = `float ridge(vec2 p){ return 1.-abs(2.*vn(p)-1.); } float caustic(vec2 p,float t){ vec2 w=vec2(vn(p*.7+t*.31),vn(p*.7+9.7-t*.27))*1.9; float a=ridge(p+w+vec2(t*.22,-t*.13)), b=ridge(p*1.37-w.yx+vec2(-t*.17,t*.21)+4.); return pow(a*b,5.)*2.6; }`;

// ---------------------------------------------------------------- soft directional shadows and volumetric fog
let LOW = false;
export function installLight(low) {
  LOW = low;
  const C = T.ShaderChunk; // shadows: sharp where a cleat meets the clay, softer the farther the light has to travel past the body
  const a = C.shadowmap_pars_fragment.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = C.shadowmap_pars_fragment.indexOf('#else', C.shadowmap_pars_fragment.indexOf('VSMShadow( shadowMap, shadowCoord.xy')), e = C.shadowmap_pars_fragment.indexOf('#endif', b);
  if (a > 0 && e > b) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, a) + `
 { float tx=1./shadowMapSize.x, wr=.26*shadowRadius, ang=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*6.2831853; float bs=0., bn=0.;
  for(int i=0;i<${low ? 5 : 8};i++){ float f=(float(i)+.5)/${low ? '5.' : '8.'}, th=ang+float(i)*2.3999632; float d=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+vec2(cos(th),sin(th))*sqrt(f)*wr)); if(d<shadowCoord.z){ bs+=d; bn+=1.; } }
  if(bn>.5){ float pen=clamp((shadowCoord.z-bs/bn)*180.*.055*shadowRadius,tx*1.4,wr); ang*=smoothstep(1.6,5.,pen/tx); float s=0.; for(int i=0;i<${low ? 9 : 16};i++){ float f=(float(i)+.5)/${low ? '9.' : '16.'}, th=ang+float(i)*2.3999632; s+=texture2DCompare(shadowMap,shadowCoord.xy+vec2(cos(th),sin(th))*sqrt(f)*pen,shadowCoord.z); } shadow=s/${low ? '9.' : '16.'}; } }
` + C.shadowmap_pars_fragment.slice(e + 6);
  // fog: thicker near the ground and over the river, drifting, and lit from the sun's side. fogFar carries the clock.
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\nvFogV = mvPosition.xyz * mat3( viewMatrix );\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vFogV;
#endif`;
  const TM = C.tonemapping_fragment; C.fog_fragment = ''; C.tonemapping_fragment = `#ifdef USE_FOG
{ float L=length(vFogV); vec3 fd=vFogV/max(L,1e-3); float s=max(dot(fd,${SUNG}),0.), cy=max(cameraPosition.y,-1.); vec3 far=cameraPosition+vFogV;
  float k=fd.y/9.; float air=exp(-(cy+1.2)/9.)*(abs(k*L)<.002?L:(1.-exp(-min(k*L,30.)))/k); air=clamp(air,0.,900.); // light gathered along the ray through a layer that thins with height
  vec2 bp=far.xz*.034+vec2(fogFar*.09,fogFar*.034); float bank=1.+.19*(sin(bp.x+1.3*sin(bp.y*.7))+sin(bp.y*1.3+1.1*sin(bp.x*.6+2.))); float riv=smoothstep(96.,170.,length(far.xz))*exp(-max(far.y+1.2,0.)/5.);
  float od=air*.00105*bank*(1.+1.5*riv); float f=1.-exp(-od); f=max(f,smoothstep(fogNear,900.,L));
  vec3 fc=mix(fogColor,vec3(1.02,.74,.50),pow(s,3.)*.75+.12*s); fc+=vec3(1.,.62,.30)*pow(s,14.)*.55;
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,f); }
#endif
` + TM } // the fog is mixed in as light, before the picture is toned

// ---------------------------------------------------------------- surfaces: noise, bumps, worn and shiny places, shade in the corners, water light
export const clock = { value: 0 };
// kind: 'plain' (concrete, paint, wood with grain: 1) or 'hide' (leather). obj: the pattern sticks to the object, for things that move
export function surf(m, { s = 1, b = .5, lo = .5, hi = .95, stain = .2, grain = 0, rim = .12, caus = 0, kind = 'plain', obj = false } = {}) {
  const u = { sA: { value: new T.Vector4(s, b, lo, hi) }, sB: { value: new T.Vector4(stain, grain, rim, caus) } }, hide = kind === 'hide', soft = lo >= .5, key = 'surf' + (soft ? 's' : '') + (hide ? 'h' : '') + (obj ? 'o' : '') + (caus ? 'c' : ''); if (soft) m.defines = { ...m.defines, ROUGH_ENV: '' }; m.onBeforeCompile = q => { Object.assign(q.uniforms, u, { sT: clock }); look(q.uniforms);
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute float oc; varying float vOc; varying vec3 wP; varying vec3 wN;').replace('#include <project_vertex>', `#include <project_vertex>
 vOc=oc;
${obj ? ' wP=position; wN=objectNormal;' : `#ifdef USE_INSTANCING
 wP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz; wN=mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal;
#else
 wP=(modelMatrix*vec4(transformed,1.)).xyz; wN=mat3(modelMatrix)*objectNormal;
#endif`}`);
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vOc; varying vec3 wP; varying vec3 wN; uniform vec4 sA, sB; uniform float sT; ${obj ? 'uniform mat3 normalMatrix;' : ''} float sO=1., sR=1.; vec3 sD=vec3(0.); ${LOOK} ${caus ? NOISE + CAUSTIC : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
 { vec3 n=normalize(wN), a=abs(n); vec2 p; vec3 tx=vec3(1.,0.,0.), ty=vec3(0.,1.,0.); if(a.y>.72){ p=wP.xz; ty=vec3(0.,0.,1.); } else if(a.x>a.z){ p=wP.zy; tx=vec3(0.,0.,1.); } else p=wP.xy;
  vec2 q=p*sA.x*${hide ? '3.2' : '.62'}; q.x*=mix(1.,.10,sB.y); vec4 c1=N4(p*sA.x*.45+3.), c2=N4(vec2(p.x*sA.x*2.6,p.y*sA.x*.32)+9.); float fine=texture2D(dt,q).${hide ? 'a' : 'b'}; vec2 nn=(texture2D(db,q).${hide ? 'ba' : 'rg'}*2.-1.); sD=tx*nn.x+ty*nn.y;
  float run=mix(c1.g,c2.r,step(a.y,.5)); sR=mix(sA.z,sA.w,clamp(c1.r*.9+(${hide ? '1.-fine' : 'fine'})*.40-.15,0.,1.)); float base=1.-smoothstep(0.,1.2,p.y)*step(a.y,.5); diffuseColor.rgb*=(1.-sB.x*smoothstep(.40,.72,run)*.9)*mix(1.,${hide ? '.62+.46*fine' : '.70+.46*fine'},min(1.,sB.x*3.));
  sO=mix(.62,1.,smoothstep(-.9,.55,n.y))*(1.-vOc); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor*.35+sR*.65,.06,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 normal=normalize(normal+${obj ? 'normalMatrix*sD' : 'mat3(viewMatrix)*sD'}*sA.y);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 { vec3 V=normalize(vViewPosition); float fr=pow(1.-saturate(dot(normal,V)),4.); reflectedLight.indirectDiffuse*=sO; reflectedLight.indirectSpecular*=mix(sO,1.,.25)*sO; reflectedLight.directDiffuse*=1.-vOc*.35; reflectedLight.indirectDiffuse+=fr*sB.z*vec3(.62,.56,.52)*sO;
 ${caus ? `float near=smoothstep(7.,-1.,wP.y)*step(-2.6,wP.y)*smoothstep(104.,112.,length(wP.xz)); if(near>0.) reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.84,.60)*near*sB.w*caustic(vec2(wP.x*.7-wP.z*.7,wP.y*1.5)*.9,sT)*(1.-.6*max(normalize(wN).y,0.));` : ''} }`) }; m.customProgramCacheKey = () => key; return m }

// ---------------------------------------------------------------- the river: a real mirror, clear shallows with light playing on the sand, glitter toward the sun
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) };
export const shore = a => { const d = a * 180 / Math.PI; return 150 - 38.5 * sm(19.6, 22.6, d) * (1 - sm(45.5, 50, d)) }; // where the land ends, by direction from home plate
export const RIV = [20 * Math.PI / 180, 98 * Math.PI / 180];
export const WET = 2; // the layer the mirror sees
export class River {
  constructor(scene, low, y = -1.2) {
    this.low = low; this.y = y; const w = low ? 320 : 640; this.rt = new T.WebGLRenderTarget(w, w / 2, { type: T.HalfFloatType, generateMipmaps: false }); this.cam = new T.PerspectiveCamera(); this.cam.layers.set(WET); this.m = new T.Matrix4(); this.n = 0; this.every = low ? 2 : 1; this.fr = new T.Frustum(); this.pm = new T.Matrix4(); this.box = new T.Box3(new T.Vector3(40, -2, -590), new T.Vector3(620, 0, 88));
    const g = new T.BufferGeometry(), P = [], B = [], I = [], NA = 110, NR = 12; for (let i = 0; i <= NA; i++) { const a = RIV[0] + (RIV[1] - RIV[0]) * i / NA, s = shore(a) - 1.5; for (let j = 0; j <= NR; j++) { const r = s + (620 - s) * Math.pow(j / NR, 2.2); P.push(Math.sin(a) * r, 0, -Math.cos(a) * r); B.push(r - s) } } for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; I.push(a, a + 1, b, a + 1, b + 1, b) } g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('bk', new T.Float32BufferAttribute(B, 1)); g.setIndex(I);
    this.u = { ...T.UniformsUtils.clone(T.UniformsLib.fog), mir: { value: this.rt.texture }, mm: { value: this.m }, t: clock, on: { value: 0 } };
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ fog: true, side: T.DoubleSide, uniforms: this.u, vertexShader: `attribute float bk; varying float vB; varying vec3 wP; varying vec4 mP; uniform mat4 mm;
#include <fog_pars_vertex>
void main(){ vec4 w=modelMatrix*vec4(position,1.); wP=w.xyz; vB=bk; mP=mm*w; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`, fragmentShader: `varying vec3 wP; varying vec4 mP; varying float vB; uniform sampler2D mir; uniform float t, on; ${NOISE} ${CAUSTIC}
#include <fog_pars_fragment>
float hgt(vec2 p){ return vn(p*.20+vec2(t*.16,t*.07))*1.+vn(p*.52-vec2(t*.20,-t*.13))*.42+vn(p*1.45+vec2(-t*.35,t*.30))*.16; }
void main(){ vec3 V=cameraPosition-wP; float L=length(V); V/=L; vec2 p=wP.xz; float e=.28+L*.0035, a=hgt(p), ax=hgt(p+vec2(e,0.)), az=hgt(p+vec2(0.,e)); float cl=clamp(46./L,.10,1.); vec3 N=normalize(vec3((a-ax)/e*.34*cl,1.,(a-az)/e*.34*cl));
 float fres=.02+.98*pow(1.-max(dot(N,V),0.),5.); fres=clamp(fres,0.,.96); vec2 uv=mP.xy/max(mP.w,1e-3); uv+=N.xz*vec2(.055,.11)*clamp(30./L+.35,.35,1.); vec3 sky=mix(vec3(.62,.60,.62),vec3(.36,.50,.68),clamp(reflect(-V,N).y*3.,0.,1.)); vec3 ref=mix(sky,texture2D(mir,clamp(uv,.004,.996)).rgb,on);
 float bank=vB-1.5+vn(p*.16)*4.+vn(p*.7)*1.2; float depth=clamp(bank/19.,0.,1.); vec2 bed=p-V.xz/max(V.y,.12)*depth*1.6*.35; float cs=caustic(bed*.75,t); vec3 sand=mix(vec3(.34,.27,.17),vec3(.22,.20,.13),fbm(bed*.6)); sand*=.62+.5*vn(bed*4.); sand+=vec3(1.,.86,.58)*cs*.55*(1.-depth);
 vec3 deep=vec3(.020,.062,.072)+vec3(.02,.05,.045)*max(a-.8,0.); vec3 body=mix(sand,deep,1.-exp(-depth*3.2)); body+=vec3(.03,.09,.075)*smoothstep(.75,1.35,a)*.5; // light through the crests
 vec3 c=mix(body,ref,fres*mix(.55,1.,depth)); vec3 H=normalize(V+${SUNG}); float sp=pow(max(dot(N,H),0.),420.)*7.+pow(max(dot(N,H),0.),60.)*.35; c+=vec3(1.,.74,.44)*sp;
 float foam=smoothstep(.9,.0,abs(bank-.4+sin(t*.7+p.x*.3)*.35))*smoothstep(.42,.7,vn(p*2.6+t*.2)); c=mix(c,vec3(.86,.84,.78),foam*.6);
 gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));
    this.mesh.position.y = y; this.mesh.frustumCulled = false; scene.add(this.mesh) }
  sees(o) { o.traverse(q => q.layers.enable(WET)) }
  render(r, scene, cam) { // before the main picture: draw the park upside down, only what stands above the water
    if (cam.matrixWorld.elements[13] < 3.1) { this.seen = false; return } this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.seen = this.fr.intersectsBox(this.box); if (!this.seen || this.n++ % this.every && this.u.on.value) return;
    const c = this.cam, P = V1.setFromMatrixPosition(cam.matrixWorld), F = V2.set(0, 0, -1).transformDirection(cam.matrixWorld), U = V3.set(0, 1, 0).transformDirection(cam.matrixWorld); c.position.set(P.x, 2 * this.y - P.y, P.z); F.y *= -1; U.y *= -1; F.add(c.position); c.up.copy(U); c.lookAt(F); c.projectionMatrix.copy(cam.projectionMatrix); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    { const pl = PL.set(V4.set(0, 1, 0), -this.y - .02).applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, k = CP.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); Q4.x = (Math.sign(k.x) + e[8]) / e[0]; Q4.y = (Math.sign(k.y) + e[9]) / e[5]; Q4.z = -1; Q4.w = (1 + e[10]) / e[14]; k.multiplyScalar(2 / k.dot(Q4)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w }
    const xr = r.xr.enabled, sh = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(old); r.xr.enabled = xr; r.shadowMap.autoUpdate = sh; this.u.on.value = 1 }
}
const V1 = new T.Vector3(), V2 = new T.Vector3(), V3 = new T.Vector3(), V4 = new T.Vector3(), PL = new T.Plane(), CP = new T.Vector4(), Q4 = new T.Vector4();

// ---------------------------------------------------------------- floodlight beams: short marches through drifting haze
export function beams(scene, list, low) { // list: [{ p: [x,y,z], to: [x,y,z] }]
  const LEN = 44, R0 = 4.6, R1 = 15, g = new T.CylinderGeometry(R0, R1, LEN, 28, 1, false).translate(0, -LEN / 2, 0); const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.BackSide, blending: T.AdditiveBlending, uniforms: { t: clock, k: { value: .085 } }, vertexShader: 'varying vec3 lp; varying vec3 lc; varying vec3 off; void main(){ lp=position; mat4 im=modelMatrix*instanceMatrix; mat3 r=mat3(im); lc=(cameraPosition-im[3].xyz)*r; off=im[3].xyz; gl_Position=projectionMatrix*viewMatrix*im*vec4(position,1.); }',
    fragmentShader: `varying vec3 lp; varying vec3 lc; varying vec3 off; uniform float t, k; ${NOISE} void main(){ const float K=${((R1 - R0) / LEN).toFixed(5)}, R=${R0.toFixed(2)}, H=${LEN.toFixed(1)}; vec3 d=lp-lc; float far=length(d); d/=far; // where the ray enters the cone
 vec3 o=lc; float ro=R-K*o.y, rd=-K*d.y; float A=dot(d.xz,d.xz)-rd*rd, B=dot(o.xz,d.xz)-ro*rd, C=dot(o.xz,o.xz)-ro*ro; float D=max(B*B-A*C,0.); float t0=A<1e-3?0.:(-B-sqrt(D))/A; float ta=(0.-o.y)/(abs(d.y)<1e-4?1e-4:d.y), tb=(-H-o.y)/(abs(d.y)<1e-4?1e-4:d.y); t0=max(max(t0,min(ta,tb)),0.); t0=min(t0,far);
 float st=(far-t0)/${low ? '5.' : '10.'}, s=0., j=h21(gl_FragCoord.xy*.37); for(int i=0;i<${low ? 5 : 10};i++){ vec3 q=o+d*(t0+st*(float(i)+j)); float h=clamp(-q.y/H,0.,1.), r=length(q.xz)/(R-K*q.y); s+=pow(max(1.-r*r,0.),1.6)*pow(1.-h,1.7)*smoothstep(0.,.05,h)*(.45+1.1*vn((q.xz+off.xz)*.16+vec2(t*.22,q.y*.13-t*.1))); }
 gl_FragColor=vec4(vec3(1.,.93,.78)*min(s*st,26.)*k,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`.replace(/ #include/g, '\n#include').replace(/\n\s*}$/, '\n}') });
  const im = new T.InstancedMesh(g, m, list.length), o = new T.Object3D(), dn = new T.Vector3(0, -1, 0), d = new T.Vector3(); list.forEach((q, i) => { o.position.set(...q.p); d.set(...q.to).sub(o.position).normalize(); o.quaternion.setFromUnitVectors(dn, d); o.updateMatrix(); im.setMatrixAt(i, o.matrix) }); im.frustumCulled = false; im.renderOrder = 6; scene.add(im); return im }

// ---------------------------------------------------------------- glow around anything brighter than white
const FS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Glow {
  constructor(r, low) { this.low = low; const gl = r.getContext(); this.ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.w = this.h = 0; this.sc = new T.Scene(); this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.q = new T.Mesh(g); this.q.frustumCulled = false; this.sc.add(this.q);
    const M = (f, u, tm = false) => new T.ShaderMaterial({ vertexShader: FS, fragmentShader: 'varying vec2 v; uniform sampler2D a; uniform vec2 px; ' + f, uniforms: { a: { value: null }, px: { value: new T.Vector2() }, ...u }, depthTest: false, depthWrite: false, toneMapped: tm });
    this.pick = M('vec3 g(vec2 o){ vec3 c=min(texture2D(a,v+o*px).rgb,vec3(14.)); float b=max(c.r,max(c.g,c.b)); if(!(b<20.)) return vec3(0.); return c*smoothstep(1.7,3.4,b)/(1.+b*.10); } void main(){ gl_FragColor=vec4((g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.25,1.); }');
    this.down = M('void main(){ vec3 c=texture2D(a,v).rgb*4.; c+=texture2D(a,v+px*vec2(1.,1.)).rgb+texture2D(a,v+px*vec2(-1.,1.)).rgb+texture2D(a,v+px*vec2(1.,-1.)).rgb+texture2D(a,v+px*vec2(-1.,-1.)).rgb; gl_FragColor=vec4(c*.125,1.); }');
    this.up = M('uniform float k; void main(){ vec3 c=texture2D(a,v+px*vec2(-2.,0.)).rgb+texture2D(a,v+px*vec2(2.,0.)).rgb+texture2D(a,v+px*vec2(0.,2.)).rgb+texture2D(a,v+px*vec2(0.,-2.)).rgb+2.*(texture2D(a,v+px*vec2(-1.,1.)).rgb+texture2D(a,v+px*vec2(1.,1.)).rgb+texture2D(a,v+px*vec2(-1.,-1.)).rgb+texture2D(a,v+px*vec2(1.,-1.)).rgb); gl_FragColor=vec4(c/12.*k,1.); }', { k: { value: 1 } }); this.up.blending = T.AdditiveBlending; this.up.transparent = true;
    this.mix = M(`uniform sampler2D b; void main(){ vec3 c=texture2D(a,v).rgb+texture2D(b,v).rgb*.62; if(!(dot(c,c)<1e8)) c=texture2D(b,v).rgb; gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
 gl_FragColor.rgb+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.067,.0058))))-.5)/255.; }`, { b: { value: null } }, true) }
  size(w, h) { if (w === this.w && h === this.h) return; this.free(); this.w = w; this.h = h; this.rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: this.low ? 2 : 4 }); this.L = []; let a = w >> 2, b = h >> 2; for (let i = 0; i < 4 && Math.min(a, b) > 6; i++) { this.L.push(new T.WebGLRenderTarget(a, b, { type: T.HalfFloatType, depthBuffer: false })); a >>= 1; b >>= 1 } }
  free() { this.rt?.dispose(); this.L?.forEach(t => t.dispose()); this.w = 0 }
  pass(r, m, src, dst, k) { m.uniforms.a.value = src.texture; m.uniforms.px.value.set(1 / src.width, 1 / src.height); if (k !== undefined) m.uniforms.k.value = k; this.q.material = m; r.setRenderTarget(dst); r.render(this.sc, this.cam) }
  render(r, scene, cam) { const s = r.getDrawingBufferSize(SZ); this.size(s.x, s.y); r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); const L = this.L, ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; this.pass(r, this.pick, this.rt, L[0]); for (let i = 1; i < L.length; i++) this.pass(r, this.down, L[i - 1], L[i]); r.autoClear = false; for (let i = L.length - 1; i > 0; i--) this.pass(r, this.up, L[i], L[i - 1], .9); r.autoClear = ac; this.mix.uniforms.b.value = L[0].texture; this.pass(r, this.mix, this.rt, null); r.shadowMap.autoUpdate = sh }
}
const SZ = new T.Vector2();
