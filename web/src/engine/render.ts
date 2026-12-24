import type { Mesh, V3 } from './mesh';
import { Camera, look, type M4, mul4, ortho } from './camera';
import { type Light, LIGHTS, type Material, MATERIALS } from './looks';

const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
const VS = `${HEAD}layout(location=0)in vec3 a;layout(location=1)in vec4 b;layout(location=2)in vec2 c;uniform mat4 uVP,uM;out vec3 p,n;out float mask,cav,heat;
void main(){vec4 w=uM*vec4(a,1.);p=w.xyz;n=mat3(uM)*b.xyz;mask=b.w;cav=c.x;heat=c.y;gl_Position=uVP*w;}`;
const DEPTH = `${HEAD}in vec3 p;uniform vec4 uClip;void main(){if(dot(p,uClip.xyz)>uClip.w)discard;}`;
const FULL = `${HEAD}out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}`;
const AO = `${HEAD}in vec2 uv;uniform sampler2D uD;uniform mat4 uP,uIP;uniform float uR;uniform vec2 uPx;out vec4 o;
vec3 at(vec2 q){vec4 v=uIP*vec4(vec3(q,texture(uD,q).r)*2.-1.,1.);return v.xyz/v.w;}
void main(){float d=texture(uD,uv).r;if(d>=1.){o=vec4(1);return;}vec3 p=at(uv);
vec3 r=at(uv+vec2(uPx.x,0))-p,l=p-at(uv-vec2(uPx.x,0)),u=at(uv+vec2(0,uPx.y))-p,e=p-at(uv-vec2(0,uPx.y));
vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(e.z)?u:e));
float s=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831,sum=0.;
for(int i=0;i<14;i++){float k=(float(i)+.5)/14.,t=s+float(i)*2.39996,z=1.-k*.9,q=sqrt(1.-z*z);vec3 h=vec3(cos(t)*q,sin(t)*q,z);
vec3 up=abs(n.z)<.99?vec3(0,0,1):vec3(1,0,0),x=normalize(cross(up,n)),y=cross(n,x);float R=uR*(.08+.92*fract(float(i)*.618+.3)*fract(float(i)*.618+.3));
vec3 c=p+(x*h.x+y*h.y+n*h.z)*R+n*uR*.012;vec4 f=uP*vec4(c,1.);vec2 g=f.xy/f.w*.5+.5;float zz=at(g).z,gap=zz-c.z;sum+=step(.0,gap)*smoothstep(1.,.3,abs(p.z-zz)/uR/1.6);}
o=vec4(pow(1.-sum/14.,1.5));}`;
const BLUR = `${HEAD}in vec2 uv;uniform sampler2D uA,uD;uniform vec2 uPx;uniform float uZ;out vec4 o;float z(vec2 q){return texture(uD,q).r;}
void main(){float c=z(uv),s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 q=uv+uPx*float(i);float k=exp(-float(i*i)*.12)*max(1e-4,1.-abs(z(q)-c)*uZ);s+=texture(uA,q).r*k;w+=k;}o=vec4(s/w);}`;
const NOISE = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return ns(p)*.5+ns(p*2.03+7.)*.25+ns(p*4.1+3.)*.125+ns(p*8.3)*.0625;}`;
const SHADOW = `uniform sampler2DShadow uS;uniform mat4 uSVP;uniform float uSoft,uBias;
float shade(vec3 p,vec3 n,float l){vec3 q=(uSVP*vec4(p+n*uBias*(2.-l),1.)).xyz*.5+.5;if(q.z>1.||any(lessThan(q.xy,vec2(0)))||any(greaterThan(q.xy,vec2(1))))return 1.;float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831,s=0.;
for(int i=0;i<16;i++){float r=sqrt((float(i)+.5)/16.)*uSoft,t=a+float(i)*2.39996;s+=texture(uS,vec3(q.xy+r*vec2(cos(t),sin(t)),q.z));}return s/16.;}`;
const TONE = 'vec3 tone(vec3 c){c*=.92;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}';
const MAIN = `${HEAD}in vec3 p,n;in float mask,cav,heat;out vec4 o;uniform sampler2D uA;uniform vec2 uRes;uniform vec3 uEye,uBack,uBase,uDeep,uHigh,uKey,uFill,uRim,uKd,uFd,uRd,uSky,uFloor;
uniform float uFlat,uRough,uMetal,uSub,uGrain,uCav,uScale,uUseA,uFacet,uHeat,uGhost;uniform int uKind;uniform vec4 uClip;uniform vec3 uMid;${NOISE}${SHADOW}${TONE}
float lobe(vec3 d,vec3 l,float r,float a){float w=a+r*r*.95;return exp((dot(d,l)-1.)/w)*a/w;}
void main(){if(dot(p,uClip.xyz)>uClip.w)discard;vec3 V=uFlat>.5?uBack:normalize(uEye-p),N=normalize(n);if(uFacet>.5){N=normalize(cross(dFdx(p),dFdy(p)));}
if(!gl_FrontFacing){o=vec4(tone(vec3(.55,.16,.08)*(.35+.4*abs(dot(N,V)))),1.);return;}
if(uGhost>.0){float f=1.-abs(dot(N,V));o=vec4(tone(uBase*(.4+f*1.3)),uGhost*(.35+.65*f));return;}
vec3 q=(p-uMid)/uScale;float c=clamp(cav*uCav,-1.,1.),ao=uUseA>.5?texture(uA,gl_FragCoord.xy/uRes).r:1.,rough=uRough,metal=uMetal;
if(uGrain>0.){float e=.004;vec3 g=q*(uKind==3?95.:140.);float a=fb(g);vec3 d=vec3(fb(g+vec3(.35,0,0)),fb(g+vec3(0,.35,0)),fb(g+vec3(0,0,.35)))-a;N=normalize(N-(d-N*dot(d,N))*uGrain*.55);}
vec3 alb=uBase;float pit=max(c,0.),edge=max(-c,0.);
if(uKind==1){float v=fb(q*5.+3.*fb(q*4.)),w=abs(fb(q*3.2+2.2*fb(q*2.6+5.))-.47);float k=smoothstep(.05,.0,w)*.55+smoothstep(.012,.0,w)*.45;alb=mix(alb,uBase.r<.1?vec3(.55):vec3(.3,.31,.33),k*(uBase.r<.1?.55:.42));alb*=.9+.2*v;}
if(uKind==2){float r=length(q.xz*vec2(1.,1.25)+.18*vec2(fb(q*2.),fb(q*2.+9.)))*15.+fb(q*vec3(3,.7,3))*2.6,k=fract(r);k=smoothstep(0.,.75,k)*smoothstep(1.,.86,k);alb=mix(uBase*1.35,uDeep*1.7,k*.75);alb*=.86+.3*ns(q*vec3(150,5,150));rough+=.1*k;}
if(uKind==3){float v=fb(q*14.),w=ns(q*150.);alb*=.84+.32*v;alb=mix(alb,uDeep,smoothstep(.8,.95,w)*.4);}
if(uKind==5){float v=ns(q*60.)*.6+ns(q*131.)*.4,w=ns(q*85.+9.)*.6+ns(q*180.)*.4,x=ns(q*44.+4.);alb=mix(alb,uHigh*1.25,smoothstep(.5,.7,v));alb=mix(alb,vec3(.02),smoothstep(.62,.72,w)*.9);alb=mix(alb,vec3(.42,.3,.25),smoothstep(.68,.78,x)*.5);}
if(uKind==4){float v=fb(q*7.)+.3*fb(q*24.),k=smoothstep(.42,.78,v*.72+pit*.8+(1.-ao)*.5+max(0.,N.y)*.12-edge*.6);alb=mix(alb,uDeep*(1.+.5*v),k);metal*=1.-k;rough=mix(rough,.85,k);}
else alb=mix(alb,uDeep,clamp(pit*.7+(uMetal>.5?(1.-ao)*.75:0.),0.,1.));
alb=mix(alb,uHigh,edge*.55);if(uMetal>.5)rough=clamp(rough+.25*pit-.08*edge+(fb(q*20.)-.45)*.18,.08,1.);
float kl=dot(N,uKd),sh=kl>-.35?shade(p,N,clamp(kl,0.,1.)):0.,w=uSub;vec3 F0=mix(vec3(.045),alb,metal),R=reflect(-V,N);float nv=max(dot(N,V),1e-3);
vec3 wrap=pow(vec3(clamp((kl+w)/(1.+w),0.,1.)),vec3(1.)+w*vec3(.25,.9,1.3));sh=mix(sh,1.,w*.12);
vec3 occ=pow(vec3(ao),mix(vec3(1.),vec3(.72,.95,1.08),w*1.2));
vec3 amb=mix(uFloor,uSky,N.y*.5+.5);vec3 dif=uKey*wrap*sh+uFill*max(0.,dot(N,uFd)*.6+.4)*occ+uRim*max(0.,dot(N,uRd))*.6*occ+amb*occ;
float hor=clamp(1.+R.y*1.2,0.,1.);vec3 er=mix(uFloor,uSky*1.25,smoothstep(-.5,.6,R.y))*(.6+.4*rough);er+=uKey*2.6*lobe(R,uKd,rough,.035)*sh+uFill*2.2*lobe(R,uFd,rough,.06)+uRim*2.6*lobe(R,uRd,rough,.03);
if(metal>.3||rough<.3){vec3 s=normalize(uKd+vec3(0,.9,0));er+=uKey*.5*lobe(R,s,rough,.1)*(.5+.5*sh);}
float so=clamp(pow(nv+ao,exp2(-12.*rough-1.))-1.+ao,0.,1.);vec3 F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.);
vec3 col=alb*(1.-metal)*dif*.62+er*F*so*(1.-rough*.35);
col=mix(col,col*vec3(.22,.3,.5)+vec3(.004,.01,.03),mask*.8);
if(uHeat>.5){float g=dot(col,vec3(.3,.6,.1));col=mix(vec3(g)*.8,mix(vec3(.9,.42,.02),vec3(.85,.03,.01),clamp(heat*2.-1.,0.,1.))*(.25+g*1.4),smoothstep(.02,.2,heat));}
o=vec4(tone(col),1.);}`;
const BACK = `${HEAD}in vec2 uv;uniform vec3 uTop,uBot;uniform vec2 uC;uniform float uAsp;out vec4 o;${TONE}void main(){vec2 d=(uv-uC)*vec2(uAsp,1.);float k=smoothstep(0.,1.15,length(d));float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec3 c=mix(uTop,uBot,k);o=vec4((uTop.r>.98?vec3(1):tone(c))+(g-.5)/255.,1.);}`;
const GROUND = `${HEAD}in vec3 p;out vec4 o;uniform vec3 uMid;uniform float uScale,uDark;${SHADOW}void main(){float r=length(p.xz-uMid.xz)/uScale;float s=1.-shade(p,vec3(0,1,0),1.);o=vec4(0,0,0,s*uDark*smoothstep(1.25,.25,r));}`;

const inv4 = (m: M4): M4 => { const o = new Float32Array(16), a = Array.from({ length: 4 }, (_, r) => [0, 1, 2, 3].map((c) => m[c * 4 + r]).concat([0, 1, 2, 3].map((c) => +(c === r)))); for (let c = 0; c < 4; c++) { let p = c; for (let r = c; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c]; a[c] = a[c].map((x) => x / d); for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; a[r] = a[r].map((x, i) => x - f * a[c][i]); } } for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o; };
const dir = ([az, el]: [number, number], turn: number): V3 => { const a = az * Math.PI / 180 + turn, e = el * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
export interface Look { material: string; light: string; turn: number; follow: boolean; ao: boolean; shadow: boolean; facets: boolean; ground: boolean; clip: number | null; exposure: number }
export const LOOK: Look = { material: 'clay', light: 'studio', turn: 0, follow: true, ao: true, shadow: true, facets: false, ground: true, clip: null, exposure: 1 };
type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation> };
interface Bufs { vao: WebGLVertexArrayObject; pos: WebGLBuffer; aux: WebGLBuffer; idx: WebGLBuffer; n: number }
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export class Renderer {
  gl: WebGL2RenderingContext; private prog: Record<string, Prog> = {}; private main: Bufs; private part: Bufs; private flat: Bufs;
  private sm: { t: WebGLTexture; f: WebGLFramebuffer; n: number }; private half: { w: number; h: number; d: WebGLTexture; a: WebGLTexture[]; f: WebGLFramebuffer[] } | null = null;
  private none: WebGLVertexArrayObject; private shadowKey = ''; private geo = 0; heat: Float32Array | null = null; ghost: { m: M4; on: boolean; cut: boolean } = { m: ID, on: false, cut: false };
  bounds: { min: V3; max: V3 } = { min: [-1, -1, -1], max: [1, 1, 1] }; lost = false;
  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl'); this.gl = gl; this.none = gl.createVertexArray()!;
    this.compile(); this.main = this.bufs(); this.part = this.bufs(); this.flat = this.bufs();
    this.load(this.flat, new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), new Float32Array(12), new Uint32Array([0, 2, 1, 0, 3, 2]));
    const n = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), t = this.depthTex(n, n, true), f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); this.sm = { t, f, n };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
  }
  private compile() {
    const gl = this.gl, make = (k: string, v: string, f: string) => {
      const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${k}: ${gl.getShaderInfoLog(q)}`); gl.attachShader(p, q); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${k}: ${gl.getProgramInfoLog(p)}`);
      const u: Prog['u'] = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i)!; u[a.name] = gl.getUniformLocation(p, a.name)!; } this.prog[k] = { p, u };
    };
    make('main', VS, MAIN); make('depth', VS, DEPTH); make('ao', FULL, AO); make('blur', FULL, BLUR); make('back', FULL, BACK); make('ground', VS, GROUND);
  }
  private bufs(): Bufs {
    const gl = this.gl, b = { vao: gl.createVertexArray()!, pos: gl.createBuffer()!, aux: gl.createBuffer()!, idx: gl.createBuffer()!, n: 0 };
    gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.aux); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.SHORT, true, 12, 0); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.SHORT, true, 12, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.idx); gl.bindVertexArray(null); return b;
  }
  private load(b: Bufs, pos: Float32Array, nrm: Float32Array, idx: Uint32Array) {
    const gl = this.gl, n = pos.length / 3, a = new Int16Array(n * 6); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 6 + k] = nrm[i * 3 + k] * 32767;
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, b.aux); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    gl.bindVertexArray(b.vao); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null); b.n = idx.length;
  }
  /** Shows a see-through part before it is added or carved. */
  setGhost(m: { pos: Float32Array; nrm: Float32Array; idx: Uint32Array } | null) { this.ghost.on = !!m; if (m) this.load(this.part, m.pos, m.nrm, m.idx); }
  private pack(m: Mesh, a: Int16Array, from: number, to: number) {
    const { nrm, mask, cav } = m, h = this.heat;
    for (let v = from, i = 0; v < to; v++, i += 6) { const o = v * 3; a[i] = nrm[o] * 32767; a[i + 1] = nrm[o + 1] * 32767; a[i + 2] = nrm[o + 2] * 32767; a[i + 3] = mask[v] * 32767; a[i + 4] = Math.max(-1, Math.min(1, cav[v] * 2)) * 32767; a[i + 5] = h ? (h[v] ?? 0) * 32767 : 0; }
  }
  /** Sends what changed in the mesh to the graphics card. */
  upload(m: Mesh) {
    const gl = this.gl, b = this.main; gl.bindVertexArray(null);
    if (m.allDirty) {
      const cap = m.pos.length / 3, a = new Int16Array(m.nv * 6); this.pack(m, a, 0, m.nv);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.bufferData(gl.ARRAY_BUFFER, m.pos.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos, 0, m.nv * 3);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.aux); gl.bufferData(gl.ARRAY_BUFFER, cap * 12, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a);
      gl.bindVertexArray(b.vao); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, m.idx, 0, m.nt * 3); gl.bindVertexArray(null); m.allDirty = false; this.geo++;
    } else {
      if (m.dirtyV.size || m.dirtyT.size) this.geo++;
      const runs = (s: Set<number>) => { const l = [...s].sort((x, y) => x - y), o: [number, number][] = []; for (const i of l) { const e = o[o.length - 1]; if (e && e[1] === i) e[1]++; else o.push([i, i + 1]); } return o; };
      for (const [x, y] of runs(m.dirtyV)) { const f = x << 10, t = Math.min(m.nv, y << 10); if (t <= f) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.bufferSubData(gl.ARRAY_BUFFER, f * 12, m.pos, f * 3, (t - f) * 3); const a = new Int16Array((t - f) * 6); this.pack(m, a, f, t); gl.bindBuffer(gl.ARRAY_BUFFER, b.aux); gl.bufferSubData(gl.ARRAY_BUFFER, f * 12, a); }
      if (m.dirtyT.size) { gl.bindVertexArray(b.vao); for (const [x, y] of runs(m.dirtyT)) { const f = x << 10, t = Math.min(m.nt, y << 10); if (t > f) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, f * 12, m.idx, f * 3, (t - f) * 3); } gl.bindVertexArray(null); }
    }
    m.dirtyV.clear(); m.dirtyT.clear(); b.n = m.nt * 3; this.edge = m;
  }
  private edge: Mesh | null = null;
  private depthTex(w: number, h: number, cmp = false) {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    const f = cmp ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (cmp) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); } return t;
  }
  private sized(w: number, h: number) {
    const gl = this.gl; if (this.half && this.half.w === w && this.half.h === h) return this.half;
    if (this.half) { gl.deleteTexture(this.half.d); this.half.a.forEach((t) => gl.deleteTexture(t)); this.half.f.forEach((f) => gl.deleteFramebuffer(f)); }
    const d = this.depthTex(w, h), a = [0, 1].map(() => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; });
    const f = [d, ...a].map((t, i) => { const q = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, q); gl.framebufferTexture2D(gl.FRAMEBUFFER, i ? gl.COLOR_ATTACHMENT0 : gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); return q; });
    return this.half = { w, h, d, a, f };
  }
  private use(k: string, set: Record<string, number | ArrayLike<number>>) {
    const gl = this.gl, { p, u } = this.prog[k]; gl.useProgram(p);
    for (const [n, v] of Object.entries(set)) { const l = u[n]; if (!l) continue; if (typeof v === 'number') { if (n === 'uKind' || n === 'uA' || n === 'uD' || n === 'uS') gl.uniform1i(l, v); else gl.uniform1f(l, v); } else if (v.length === 16) gl.uniformMatrix4fv(l, false, v as M4); else if (v.length === 4) gl.uniform4fv(l, v as Float32Array); else if (v.length === 3) gl.uniform3fv(l, v as Float32Array); else gl.uniform2fv(l, v as Float32Array); }
  }
  private tex(unit: number, t: WebGLTexture) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(this.gl.TEXTURE_2D, t); }
  private body(b = this.main) { this.gl.bindVertexArray(b.vao); this.gl.drawElements(this.gl.TRIANGLES, b.n, this.gl.UNSIGNED_INT, 0); }
  /** Draws the piece into `target` (the screen when null). `fast` keeps the old shadow and skips soft shading. */
  draw(cam: Camera, look0: Look, fast = false, target: WebGLFramebuffer | null = null, W = this.canvas.width, H = this.canvas.height, clean = false) {
    const gl = this.gl; if (this.lost) return;
    const { P, VP } = cam.matrices(), L: Light = LIGHTS[look0.light] ?? LIGHTS.studio, M: Material = MATERIALS[look0.material] ?? MATERIALS.clay, { min, max } = this.bounds;
    const mid: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1, turn = look0.turn * Math.PI / 180 + (look0.follow ? cam.yaw : 0);
    const kd = dir(L.keyDir, turn), clip = look0.clip === null ? [0, 0, 0, 1e9] : (() => { const b = cam.axes.right; const e = [0, 1, 2].reduce((s, k) => s + Math.abs(b[k]) * (max[k] - min[k]) / 2, 0), c = mid[0] * b[0] + mid[1] * b[1] + mid[2] * b[2]; return [...b, c + e * (1 - 2 * look0.clip!)]; })(), cut = look0.clip !== null;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(true, true, true, true); if (cut) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    const r = size * 0.62, x: V3 = ((q: V3) => { const l = Math.hypot(...q); return [q[0] / l, q[1] / l, q[2] / l]; })([kd[2], 0, -kd[0]]), y: V3 = [kd[1] * x[2] - kd[2] * x[1], kd[2] * x[0] - kd[0] * x[2], kd[0] * x[1] - kd[1] * x[0]];
    const SVP = mul4(ortho(r, r, 0, r * 6), look(x, y, kd, [mid[0] + kd[0] * r * 3, mid[1] + kd[1] * r * 3, mid[2] + kd[2] * r * 3])), key = `${this.geo}|${kd.map((q) => q.toFixed(3))}|${r.toFixed(4)}|${mid.map((q) => q.toFixed(3))}|${clip}`;
    if (look0.shadow && key !== this.shadowKey && !fast) { this.shadowKey = key; gl.bindFramebuffer(gl.FRAMEBUFFER, this.sm.f); gl.viewport(0, 0, this.sm.n, this.sm.n); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.use('depth', { uVP: SVP, uM: ID, uClip: clip }); this.body(); gl.disable(gl.POLYGON_OFFSET_FILL); }
    const ao = look0.ao && !fast;
    if (ao) {
      const s = this.sized(Math.max(1, W >> 1), Math.max(1, H >> 1)), px = [1 / s.w, 1 / s.h], z = (cam.far - cam.near) / size * (cam.flat ? 14 : 60);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f[0]); gl.viewport(0, 0, s.w, s.h); gl.clear(gl.DEPTH_BUFFER_BIT); this.use('depth', { uVP: VP, uM: ID, uClip: clip }); this.body();
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.none);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f[1]); this.tex(1, s.d); this.use('ao', { uD: 1, uP: P, uIP: inv4(P), uR: size * 0.07, uPx: px }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const [f, t, d] of [[s.f[2], s.a[0], [px[0], 0]], [s.f[1], s.a[1], [0, px[1]]]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); this.tex(0, t); this.use('blur', { uA: 0, uD: 1, uPx: d, uZ: z }); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      this.tex(0, s.a[0]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.none);
    this.use('back', { uTop: L.back[0], uBot: L.back[1], uC: [0.5 + cam.shiftX / 2, 0.56 + cam.shiftY / 2], uAsp: W / H }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); if (!cut) gl.enable(gl.CULL_FACE); this.tex(2, this.sm.t); if (!look0.shadow) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.sm.f); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, target); this.shadowKey = ''; }
    const sh = { uS: 2, uSVP: SVP, uSoft: 0.004 + 0.012 * L.hard, uBias: size * 0.0035 }, e = look0.exposure, k = (c: V3): V3 => [c[0] * e, c[1] * e, c[2] * e];
    const all = { uVP: VP, uM: ID, uA: 0, uRes: [W, H], uEye: cam.eye, uBack: cam.axes.back, uFlat: +cam.flat, uBase: M.base, uDeep: M.deep, uHigh: M.high, uKey: k(L.key), uFill: k(L.fill), uRim: k(L.rim), uKd: kd, uFd: dir(L.fillDir, turn), uRd: dir(L.rimDir, turn), uSky: k(L.sky), uFloor: k(L.floor), uRough: M.rough, uMetal: M.metal, uSub: M.soft, uGrain: M.grain, uCav: this.cavity(size), uScale: size * 0.6, uUseA: +ao, uFacet: +look0.facets, uHeat: +(!!this.heat && !clean), uGhost: 0, uKind: M.kind, uClip: clip, uMid: mid, ...sh };
    this.use('main', all); this.body();
    if (look0.ground && L.back[0][0] < 0.99 && cam.pitch > -0.02) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); gl.depthMask(false); const g = size * 1.4; this.use('ground', { uVP: VP, uM: [g, 0, 0, 0, 0, 1, 0, 0, 0, 0, g, 0, mid[0], min[1] - size * 0.001, mid[2], 1], uMid: mid, uScale: size, uDark: 0.62, ...sh }); this.body(this.flat); gl.depthMask(true); }
    if (this.ghost.on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.CULL_FACE); for (const [f, g] of [[gl.GREATER, 0.35], [gl.LEQUAL, 0.95]] as const) { gl.depthFunc(f); this.use('main', { ...all, uM: this.ghost.m, uClip: [0, 0, 0, 1e9], uGhost: g, uBase: this.ghost.cut ? [0.9, 0.16, 0.06] : [0.1, 0.45, 0.85] }); this.body(this.part); } gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindVertexArray(null);
  }
  /** Bend per edge depends on triangle size, so scale it to the whole piece. */
  private cavity(size: number) { const m = this.edge; if (!m || !m.nt) return 1; const [a, b, c] = [m.idx[0] * 3, m.idx[1] * 3, m.idx[2] * 3], d = (x: number, y: number) => Math.hypot(m.pos[x] - m.pos[y], m.pos[x + 1] - m.pos[y + 1], m.pos[x + 2] - m.pos[y + 2]); return Math.min(9, 0.0075 * size / Math.max(1e-6, (d(a, b) + d(b, c) + d(c, a)) / 3)); }
  /** A picture of the piece at any size, as pixels from the top row down. */
  shot(cam: Camera, look0: Look, w: number, h: number): HTMLCanvasElement {
    const gl = this.gl, ms = gl.createFramebuffer()!, rb = [gl.createRenderbuffer()!, gl.createRenderbuffer()!], n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), f = gl.createFramebuffer()!, t = gl.createTexture()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms); for (const [i, k, a] of [[0, gl.RGBA8, gl.COLOR_ATTACHMENT0], [1, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, k, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, rb[i]); }
    const c = Object.assign(new Camera(), cam, { w, ht: h }), g = this.ghost.on; this.ghost.on = false; this.draw(c, look0, false, ms, w, h, true); this.ghost.on = g;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    rb.forEach((q) => gl.deleteRenderbuffer(q)); gl.deleteTexture(t); gl.deleteFramebuffer(ms); gl.deleteFramebuffer(f);
    const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d')!, im = x.createImageData(w, h); for (let r = 0; r < h; r++) im.data.set(px.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; x.putImageData(im, 0, 0); return o;
  }
}
