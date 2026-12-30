// The renderer: plain WebGL2, no libraries. Everything is drawn by instances, so three hundred figures cost
// about as much as a dozen. Per frame: shadows -> height map (soft occlusion) -> light field (candles and
// flashes, as many as you like) -> table, board and figures -> depth of field -> bloom -> screen.
// A trail map remembers every footprint until the snow has covered it.
import { STRIDE, type Vec3 } from './kit.ts';

export const FIELD = [116, 87]; // what the height map, the light field and the trail map cover
export const FLOATS = 16; // per instance: place+size, turn, anim, tint

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
vec3 sane(vec3 c){ return any(equal(floatBitsToUint(c)&0x7f800000u,uvec3(0x7f800000u))) ? vec3(0.) : c; }
`;
const COMMON = `
uniform vec3 uCam, uSun, uSunCol, uAmbS, uAmbG, uRoom; uniform float uTime, uNight;
const vec2 FIELD = vec2(${FIELD[0]}., ${FIELD[1]}.);
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

const SOLID_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol; layout(location=3) in vec3 aMat;
layout(location=4) in vec4 iPlace; layout(location=5) in vec4 iTurn; layout(location=6) in vec4 iAnim; layout(location=7) in vec4 iTint;
uniform mat4 uVP; uniform vec3 uP1, uP2; uniform float uTime;
out vec3 vP, vN, vC; flat out float vM; out float vA; flat out vec4 vI, vT;
vec3 spin(vec4 q, vec3 v){ return v+2.*cross(q.xyz, cross(q.xyz,v)+q.w*v); }
vec3 tip(vec3 v, float a){ float c=cos(a), s=sin(a); return vec3(v.x, v.y*c-v.z*s, v.y*s+v.z*c); }
void main(){
  vec3 p=aPos, n=aNor; vM=aMat.x; vA=aMat.y;
  if (aMat.z>.5) { bool one = aMat.z<1.5; vec3 o = one?uP1:uP2; float a = one?iAnim.x:iAnim.y; p = tip(p-o,a)+o; n = tip(n,a); }
  if (vM==4.) p.y += aMat.y;
  if (vM==8.) { float k=p.y-aMat.y; float t=uTime+iPlace.x*3.1+iPlace.z*1.7; p.x+=sin(t*7.+p.y*9.)*k*.12; p.z+=cos(t*6.1+p.y*8.)*k*.10; p.y+=k*.16*sin(t*9.); }
  if (vM==16.) { float k=aMat.y; float t=uTime*5.+iPlace.x*2.3+iPlace.z; p.z+=sin(t-k*4.)*k*.09; p.y+=cos(t*.8-k*3.)*k*.03; }
  vec3 w = spin(iTurn,p*iPlace.w)+iPlace.xyz; vP=w; vN=spin(iTurn,n); vC=aCol; vI=iAnim; vT=iTint; gl_Position=uVP*vec4(w,1.);
}`;

const SOLID_FS = `${HEAD}${COMMON}
in vec3 vP, vN, vC; flat in float vM; in float vA; flat in vec4 vI, vT; out vec4 o;
uniform sampler2DShadow uShadow; uniform sampler2D uHeight, uGlow, uPaper, uTrail; uniform mat4 uSunVP; uniform sampler2D uBlobs; uniform float uSoft, uPortrait, uFine, uWide; // uFine: 1 near enough to see the grain of the snow, 0 too far away. uWide: 1 when all of the board is looked at
float shade(vec3 p, vec3 n){
  vec4 s=uSunVP*vec4(p+n*.035,1.); vec3 c=s.xyz*.5+.5; if (any(greaterThan(abs(s.xy),vec2(.99)))) return 1.;
  float a=hash(gl_FragCoord.xy)*6.283, sum=0.; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
  int taps=uFine>0.?8:4;
  for (int i=0;i<taps;i++){ float t=float(i)*2.4, r=sqrt((float(i)+.5)/float(taps))*uSoft; sum+=texture(uShadow, vec3(c.xy+R*vec2(cos(t),sin(t))*r, c.z-.0009)); }
  return sum/float(taps);
}
float occlusion(vec3 p, vec3 n){
  float occ=0.; vec2 uv=p.xz/FIELD+.5;
  for (int i=1;i<6;i++){ float r=.0625*exp2(float(i)); float h=textureLod(uHeight, uv+n.xz*r*.8/FIELD, float(i)).r; occ+=clamp((h-p.y)/(r*1.6),0.,1.)*.30; }
  return exp(-occ);
}
vec3 env(vec3 r){ return mix(uAmbG*.8, uAmbS*.9, smoothstep(-.2,.7,r.y)) + uSunCol*.45*pow(max(dot(r,uSun),0.),40.) + vec3(1.,.62,.3)*.35*smoothstep(.55,.9,noise(r.xz*3.+4.))*smoothstep(-.2,.3,r.y); }
void main(){
  int m=int(vM+.5); vec3 V=normalize(uCam-vP), G=cross(dFdx(vP),dFdy(vP)); vec3 N=dot(vN,vN)>1e-9?normalize(vN):vec3(0.,1.,0.); if (dot(G,V)<0.) G=-G; if (dot(N,G)<0.) N=-N;
  if (m==13) { float a=vA*vT.w; vec3 c=vT.rgb*(1.+vI.z); o=vec4(c*a, a*(1.-vI.w)); return; }
  if (m==9) { float f=pow(1.-abs(dot(N,V)),2.5); vec3 c=vC*(uAmbS*.5+.12)+env(reflect(-V,N))*(.25+f); o=vec4(c*(vA+f*.6), vA*.5+f*.4); return; }
  vec3 alb=vC, emit=vec3(0.); float wrap=0., spec=0., shine=30., refl=0.;
  vec2 uv=vP.xz/FIELD+.5; bool snowy=m==4||m==7;
  if (m==14||m==16) { alb=vT.rgb*(m==16?1.:(vC.r*1.0)); wrap=m==16?.4:.1; }
  if (m==11) { vec4 t=texture(uPaper,vC.xy); alb=t.rgb*t.rgb; spec=.12; shine=20.; }
  if (m==0) { float s=smoothstep(.6,.85,N.y+(noise(vP.xz*7.)-.5)*.35); alb=mix(alb,vec3(.93,.95,.98),s); wrap=.3*s; }
  if (m==17) { float s=smoothstep(.44,.66,N.y+(noise(vP.xz*4.+vP.y)-.5)*.35); alb=mix(vC*(.75+.5*noise(vec2(vP.y*6.,vP.x*3.+vP.z*3.))),vec3(.92,.945,.985),s); wrap=.25*s; }
  if (snowy) {
    alb=m==7?vC:vec3(.93,.95,.985); wrap=.3;
    if (m==7) {
      vec2 e=vec2(.10,0.); vec3 bump=vec3(0.); if (uFine>0.) { float n0=fbm(vP.xz*1.4); bump=vec3(n0-fbm((vP.xz+e.xy)*1.4),0.,n0-fbm((vP.xz+e.yx)*1.4))*2.2*uFine; }
      vec4 tr=texture(uTrail,uv); vec2 px=1.4/vec2(textureSize(uTrail,0)); float tx=texture(uTrail,uv+vec2(px.x,0.)).r-texture(uTrail,uv-vec2(px.x,0.)).r, tz=texture(uTrail,uv+vec2(0.,px.y)).r-texture(uTrail,uv-vec2(0.,px.y)).r;
      bump+=vec3(tx,0.,tz)*1.5; N=normalize(N+bump);
      alb*=.95+.08*noise(vP.xz*9.); alb=mix(alb,vec3(.60,.68,.84),tr.r*.42); alb=mix(alb,vec3(.30,.20,.16),clamp(tr.g*.85*(.6+.7*noise(vP.xz*7.)),0.,.8));
      float w=fwidth(vA), seam=smoothstep(.97-w*1.5,1.-w*.4,vA); alb=mix(alb,vec3(.40,.48,.66),seam*.42*(1.-uWide*(1.-.7*smoothstep(.02,.2,vP.y)))); }     // the line between two hexes
    vec2 g=floor(vP.xz*34.+vP.y*11.); float tw=uFine>0.?hash(g):0.; if (tw>.985) emit+=(uSunCol*.5+.12)*pow(max(0.,sin(tw*900.+dot(V,vec3(31.,17.,23.))*6.)),24.)*1.1*uFine;
  }
  if (m==5) { vec2 q=vP.xz; float cr=smoothstep(.05,.0,abs(noise(q*1.9)-.5))*.4+smoothstep(.02,.0,abs(noise(q.yx*4.+3.)-.5))*.25; vec4 tr=texture(uTrail,uv); alb=mix(alb,vec3(.93,.97,1.),clamp(cr+tr.r*.35,0.,1.)); refl=.30; spec=.9; shine=90.; float snow=smoothstep(.80,.99,vA+(noise(q*3.)-.5)*.3); alb=mix(alb,vec3(.93,.95,.985),snow); refl*=1.-snow; }
  if (m==6) { refl=.42; spec=.9; shine=46.; if (vC.r>10.) alb=vT.rgb; }
  if (m==10) { float id=floor(vP.z*.23+40.), gr=fbm(vec2(vP.x*.26+id*17.,vP.z*7.)); alb=mix(vC*.62,vC*1.25,gr)*(.84+.3*hash(vec2(id,3.))); alb*=.72+.28*smoothstep(0.,.02,.5-abs(fract(vP.z*.23+40.)-.5)); spec=.18; shine=24.; refl=.05; }
  if (m==12) { alb=vC*(.8+.4*noise(vP.xz*40.))*(.9+.2*fbm(vP.xz)); wrap=.25; }
  if (m==15) { alb=mix(vC,vT.rgb,vA); emit+=mix(vT.rgb*.9,vec3(1.,.80,.36)*2.2,.75)*vI.z*vA; spec=.5; }
  if (m==2) { float on=clamp(vI.z,0.,1.)*(.35+.65*uNight), lum=.82+.18*sin(uTime*(1.+vA*2.)+vA*90.)*sin(uTime*2.3+vA*37.); alb=mix(vec3(.10,.15,.2),vC*.4,on); emit+=vC*on*2.0*lum; refl=.3*(1.-on); }
  if (m==3) { float tw=vA<=0.?1.:.45+.55*smoothstep(-.3,.6,sin(uTime*2.1+vA*37.7)); emit+=vC*(.25+2.6*uNight)*tw*clamp(vI.z,0.,1.); alb=vC; spec=.6; refl=.12; }
  if (m==8) { emit+=vC*3.2; alb=vec3(0.); }

  float nl=dot(N,uSun), d=max(0.,(nl+wrap)/(1.+wrap)), blob=uWide>0.&&(m==7||m==5)?texture(uBlobs,uv).r*uWide:0., sh=d>0.?(uWide<1.?mix(shade(vP,N),1.,uWide):1.)*(1.-blob):0.; vec2 far=abs(vP.xz)/FIELD*2.; float inside=(1.-smoothstep(.93,1.,max(far.x,far.y)))*(1.-uPortrait);
  float ao=(uWide<1.?mix(1.,occlusion(vP,N),inside*(1.-uWide)):1.)*(1.-blob*.45); vec3 sun=uSunCol*d*sh; if (snowy) sun+=uSunCol*vec3(.1,.16,.3)*(1.-sh*d)*.28;
  vec3 amb=mix(uAmbG,uAmbS,N.y*.5+.5)*ao; vec2 e=vec2(.008,0.); const vec3 L3=vec3(.4,.4,.2);
  vec3 glow=texture(uGlow,uv).rgb; glow/=1.+dot(glow,L3)*.55;
  vec2 grad=vec2(dot(texture(uGlow,uv+e.xy).rgb-texture(uGlow,uv-e.xy).rgb,L3),dot(texture(uGlow,uv+e.yx).rgb-texture(uGlow,uv-e.yx).rgb,L3));
  float face=.6+.4*dot(N,normalize(vec3(grad.x,.25,grad.y)+1e-5)); vec3 lamp=glow*face*(1.-smoothstep(.8,5.,vP.y))*mix(.5,1.,ao)*inside;
  vec3 c=alb*(sun+amb+lamp*(.75+.55*uNight))+emit; vec3 H=normalize(V+uSun); c+=uSunCol*spec*pow(max(dot(N,H),0.),shine)*sh;
  if (refl>0.) { float f=refl+(1.-refl)*pow(1.-clamp(dot(N,V),0.,1.),4.)*.6; vec3 r=env(reflect(-V,N))+glow*.25*inside; c=mix(c, r*(m==6?alb*2.1:vec3(1.)), f*(m==6?.8:.7)); }
  float rim=pow(1.-clamp(dot(N,V),0.,1.),3.); if (m!=7&&m!=10&&m!=12&&vP.y<6.) c+=uAmbS*rim*.35*ao;                 // a little edge light, so that figures stand off the snow
  c=mix(c,vec3(1.6,1.45,1.3),clamp(vI.w,0.,1.)*.6);
  if (m==10||m==12) c=mix(c,uRoom,smoothstep(30.,82.,length(vP.xz*vec2(.8,1.))));
  o=vec4(clamp(sane(c),0.,24.),1.);
}`;

const FULL_VS = `${HEAD} out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const ROOM_FS = `${HEAD}${COMMON} in vec2 vUv; out vec4 o; uniform vec3 uF, uR, uU; uniform vec2 uTan; uniform float uPortrait; uniform vec3 uCard;
void main(){
  if (uPortrait>.5) { vec2 q=vUv-vec2(.5,.45); o=vec4(uCard*(1.35-1.5*dot(q,q))*(.95+.1*noise(vUv*40.)),1.); return; }
  vec2 n=(vUv*2.-1.)*uTan; vec3 rd=normalize(uF+uR*n.x+uU*n.y); vec3 c=uRoom*(1.+.5*(fbm(rd.xy*3.)-.5));
  float a=atan(rd.x,-rd.z); vec2 p=vec2(a,rd.y); const float K=.085; vec2 id=floor(p/K);   // the tree lights, a long way out of focus
  for (int j=-1;j<2;j++) for (int i=-1;i<2;i++){ vec2 c0=id+vec2(i,j); float k=hash(c0+.5); if (k<.5) continue; vec2 q=(c0+.5+(vec2(hash(c0+3.1),hash(c0+8.7))-.5)*.9)*K; float r=K*(.18+.34*hash(c0+5.3)), d=length(p-q), disc=smoothstep(r,r*.86,d)*(.55+.45*smoothstep(r*.3,r,d)), w=hash(c0+7.7);
    vec3 col=w<.55?vec3(1.,.62,.24):w<.75?vec3(1.,.22,.14):w<.9?vec3(.30,.80,.42):vec3(.45,.6,1.); c+=col*disc*(.10+.25*uNight)*(.6+.4*sin(uTime*(.4+w)+k*60.)); }
  c+=vec3(1.,.42,.12)*.5*pow(max(0.,cos(a-2.3)),6.)*smoothstep(.5,-.2,rd.y)*(.85+.15*sin(uTime*7.)*sin(uTime*4.3)); o=vec4(c,1.);
}`;
const POINT_VS = `${HEAD} layout(location=0) in vec4 aPos; layout(location=1) in vec4 aCol; uniform mat4 uVP; uniform float uScale; out vec4 vC;
void main(){ gl_Position=uVP*vec4(aPos.xyz,1.); gl_PointSize=clamp(aPos.w*uScale/gl_Position.w,1.,512.); vC=aCol; }`;
const POINT_FS = `${HEAD} in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.2,d); if(a<=0.)discard; o=vC*a; }`;
const GLOW_FS = `${HEAD} in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.)discard; float f=1.-d*d; o=vec4(vC.rgb*f*f/(1.+d*d*7.),1.); }`;
const PRINT_FS = `${HEAD} in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.)discard; o=vec4(vC.rgb*smoothstep(1.,vC.a,d),1.); }`;
const DEPTH_FS = `${HEAD} in vec3 vP; flat in float vM; out vec4 o; void main(){ if(vM==9.||vM==13.||vM==8.)discard; o=vec4(vP.y,0.,0.,1.); }`;
const FLAT_FS = `${HEAD} out vec4 o; uniform vec4 uFill; void main(){ o=uFill; }`;
const DOF_FS = `${HEAD} in vec2 vUv; out vec4 o; uniform sampler2D uTex, uDepth; uniform vec2 uPx, uClip; uniform float uFocus, uLens;
float z(vec2 u){ float d=texture(uDepth,u).r*2.-1.; return 2.*uClip.x*uClip.y/(uClip.y+uClip.x-d*(uClip.y-uClip.x)); }
float coc(float d){ return clamp(abs(d-uFocus)/d*uLens-.12*uLens*.2,0.,1.); }
void main(){ float d0=z(vUv), c0=coc(d0); vec3 s=texture(uTex,vUv).rgb; float w=1.;
  for(int i=1;i<30;i++){ float t=float(i)*2.39996, r=sqrt(float(i)/30.)*13.; vec2 u=vUv+vec2(cos(t),sin(t))*r*uPx; float d=z(u), c=coc(d); if(d>d0) c=min(c,c0*1.6); float k=smoothstep(r-2.,r+1.,c*13.); s+=min(texture(uTex,u).rgb,vec3(9.))*k; w+=k; }
  o=vec4(s/w,c0); }`;
const DOWN_FS = `${HEAD} in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ vec3 c=texture(uTex,vUv+d*uPx).rgb; if(uFirst>0.){ c=sane(c); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(1.,1.9,l)*min(1.,7./max(l,.001)); } return c; }
void main(){ o=vec4((s(vec2(0))*4.+s(vec2(-1))+s(vec2(1))+s(vec2(1,-1))+s(vec2(-1,1)))/8.,1.); }`;
const UP_FS = `${HEAD} in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); for(int i=-1;i<2;i++)for(int j=-1;j<2;j++) c+=texture(uTex,vUv+vec2(i,j)*uPx).rgb*float((2-abs(i))*(2-abs(j))); o=vec4(c/16.,1.); }`;
const SCREEN_FS = `${HEAD} in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBloom, uBlur; uniform float uTime, uVig, uDof, uTrance, uGlint, uAspect;
vec3 film(vec3 x){ x*=.95; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec2 u=vUv, p=vUv*2.-1.; float r=length(p), t=uTime*uGlint, rim=smoothstep(mix(1.05,.55,uTrance),mix(1.7,1.35,uTrance),r)*uTrance, haze=smoothstep(.6,1.1,r)*uTrance*uGlint;
  if(haze>0.){ // time runs slowly: the edges waver, like the air above a hot road. The middle keeps still, so that it can be aimed at
    float x=vUv.x*uAspect, y=vUv.y; u+=haze*vec2((sin(y*62.-t*4.6+sin(x*9.+t*.9)*1.6)+.6*sin(y*117.-t*7.1+x*14.))*.0034/uAspect,sin(x*31.+y*44.-t*3.7+sin(y*13.)*1.4)*.0034); }
  vec3 c=texture(uTex,u).rgb; if(uDof>0.){ vec4 b=texture(uBlur,u); c=mix(c,b.rgb,smoothstep(.06,.24,b.a)); }
  if(rim>0.){ // a little smear outwards, and the colours come apart
    vec3 s=vec3(0.); for(int i=0;i<6;i++){ float k=rim*float(i)*.0045; s+=vec3(texture(uTex,u-p*(k+rim*.006)*.5).r,texture(uTex,u-p*k*.5).g,texture(uTex,u-p*(k-rim*.006)*.5).b); }
    c=mix(c,s/6.,smoothstep(0.,.25,rim)); }
  c+=texture(uBloom,u).rgb*.36; vec2 q=vUv-.5; c*=1.-dot(q,q)*uVig;
  c=film(c); c=pow(c,vec3(1./2.2)); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453);
  if(uTrance>0.){ // and the dark closes in around the middle, which stays as it was, with a shimmer in it
    c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(.62,.72,1.),rim*.35)*(1.-rim*.55);
    vec2 d=p/max(r,.001); float veil=sin(d.x*5.+d.y*3.+r*7.-t*1.1)*sin(d.y*6.-d.x*4.-r*5.+t*.8); c+=vec3(.2,.32,.6)*rim*smoothstep(.1,1.,veil)*.25;
    vec2 m=vec2(q.x*uAspect,q.y)*26.+vec2(0.,-t*.25), id=floor(m); float a=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453), b=fract(a*57.3);
    float star=(1.-smoothstep(0.,.16,length(fract(m)-.25-.5*vec2(a,b))))*step(.72,b)*(.5+.5*sin(t*(1.5+a*2.)+a*40.)); c+=vec3(.8,.88,1.)*star*rim*.8; }
  o=vec4(c+(g-.5)*.016,1.); }`;

// ---------- matrices ----------
export const mat = {
  mul(a: Float32List, b: Float32List) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] =
          a[r] * b[c * 4] +
          a[r + 4] * b[c * 4 + 1] +
          a[r + 8] * b[c * 4 + 2] +
          a[r + 12] * b[c * 4 + 3];
    return o;
  },
  view(R: Vec3, U: Vec3, F: Vec3, e: Vec3) {
    const d = (v: Vec3) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
    return [R[0], U[0], -F[0], 0, R[1], U[1], -F[1], 0, R[2], U[2], -F[2], 0, d(R), d(U), -d(F), 1];
  },
  ortho(w: number, h: number, n: number, f: number) {
    return [1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];
  },
};
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as Vec3;
};
const crs = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** How much the camera sees from top to bottom, in degrees. */
export const FOV = 30;
export type Lens = ReturnType<typeof lens>;
export function lens({
  x,
  y = 0,
  z,
  yaw,
  pitch,
  dist,
  aspect,
  fov = FOV,
}: {
  x: number;
  y?: number;
  z: number;
  yaw: number;
  pitch: number;
  dist: number;
  aspect: number;
  fov?: number;
}) {
  const T = Math.tan(((fov / 2) * Math.PI) / 180),
    cp = Math.cos(pitch),
    F: Vec3 = [-Math.sin(yaw) * cp, -Math.sin(pitch), -Math.cos(yaw) * cp],
    target: Vec3 = [x, y, z];
  const pos = target.map((t, i) => t - F[i] * dist) as Vec3,
    R = norm(crs(F, [0, 1, 0])),
    U = crs(R, F),
    n = Math.max(0.3, dist * 0.12),
    f = dist + 150;
  const P = [
    1 / (T * aspect),
    0,
    0,
    0,
    0,
    1 / T,
    0,
    0,
    0,
    0,
    -(f + n) / (f - n),
    -1,
    0,
    0,
    (-2 * f * n) / (f - n),
    0,
  ];
  return {
    pos,
    F,
    R,
    U,
    target,
    dist,
    tan: [T * aspect, T],
    clip: [n, f],
    vp: mat.mul(P, mat.view(R, U, F, pos)),
    aspect,
  };
}
export const rayOf = (cam: Lens, nx: number, ny: number) =>
  norm(
    [0, 1, 2].map(
      (i) => cam.F[i] + cam.R[i] * nx * cam.tan[0] + cam.U[i] * ny * cam.tan[1],
    ) as Vec3,
  );
export function project(cam: Lens, x: number, y: number, z: number) {
  const m = cam.vp,
    w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    w,
  ];
}

type Float32List = Float32Array | number[];
type Uniforms = Record<string, number | Float32List>;
interface Program {
  p: WebGLProgram;
  u: Record<string, { at: WebGLUniformLocation | null; type: number }>;
}
interface Target {
  w: number;
  h: number;
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  /** Its depth, when something reads it later. */
  z?: WebGLTexture;
  rb?: WebGLRenderbuffer;
}
interface Buffers {
  w: number;
  h: number;
  a: Target;
  blur: Target;
  chain: Target[];
  ms: WebGLFramebuffer;
  rbs: WebGLRenderbuffer[];
}
interface Mesh {
  name: string;
  vao: WebGLVertexArrayObject;
  ibuf: WebGLBuffer;
  count: number;
  data: Float32Array;
  n: number;
  max: number;
  clear: boolean;
  shadow: boolean;
  p1: Vec3;
  p2: Vec3;
  late: boolean;
  /** One thing that is as big as the board: always in sight. */
  whole: boolean;
  /** How far it reaches to the sides and up. */
  wide: number;
  tall: number;
  /** The same with fewer corners. `far` has the copies that are far away, `plain` draws the near ones for the shadows. */
  far?: Mesh;
  plain?: { vao: WebGLVertexArrayObject; count: number };
}
/** How many pixels something as long as 1 has to be on the screen to be drawn with all its corners. */
const CLOSE = 48;
/** Points, lamps or prints: eight numbers each. */
export interface Cloud {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  data: Float32Array;
  n: number;
  max: number;
}
/** The light in the room. */
export interface Mood {
  night: number;
  sun: Vec3;
  sunCol: Vec3;
  ambS: Vec3;
  ambG: Vec3;
  room: Vec3;
}
export interface Scene {
  light: Mood;
  time: number;
  snowfall?: number;
  focus?: number;
  lensing?: number;
  /** How far the dark has closed in while time runs slowly, 0 to 1. */
  trance?: number;
  /** How fast it shimmers. 0 keeps it still. */
  glint?: number;
  /** The colour behind a figure having its picture taken. */
  portrait?: Vec3;
}

export class Renderer {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  hdr: boolean;
  solid: Program;
  depth: Program;
  room: Program;
  point: Program;
  glow: Program;
  print: Program;
  flat: Program;
  dof: Program;
  down: Program;
  up: Program;
  screen: Program;
  empty: WebGLVertexArrayObject;
  shadowSize: number;
  shadow: Target;
  height: Target;
  light: Target;
  trail: Target;
  points: Cloud;
  lamps: Cloud;
  prints: Cloud;
  /** Round shadows, for when the whole board is looked at. */
  discs: Cloud;
  blobs: Target;
  /** Which way a shadow falls, and how far for something as tall as 1. */
  fall: Vec3;
  /** How much of the detail has gone because the whole board is looked at, 0 to 1. */
  wide: number;
  meshes: Map<string, Mesh>;
  paper: WebGLTexture;
  sizes: Map<string, Buffers>;
  dofOn: boolean;
  eye: Lens | null;
  /** What is further from the eye than this is drawn with fewer corners. */
  reach: number;
  downVP: Float32Array;
  now!: Program;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    this.canvas = canvas;
    this.hdr =
      !!gl.getExtension('EXT_color_buffer_float') ||
      !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    const P = (v: string, f: string) => this.program(v, f);
    this.solid = P(SOLID_VS, SOLID_FS);
    this.depth = P(SOLID_VS, DEPTH_FS);
    this.room = P(FULL_VS, ROOM_FS);
    this.point = P(POINT_VS, POINT_FS);
    this.glow = P(POINT_VS, GLOW_FS);
    this.print = P(POINT_VS, PRINT_FS);
    this.flat = P(FULL_VS, FLAT_FS);
    this.dof = P(FULL_VS, DOF_FS);
    this.down = P(FULL_VS, DOWN_FS);
    this.up = P(FULL_VS, UP_FS);
    this.screen = P(FULL_VS, SCREEN_FS);
    this.empty = gl.createVertexArray();
    this.shadowSize = 2048;
    this.shadow = this.target(2048, 2048, { depthTex: true });
    this.height = this.target(1152, 864, { mips: true, depth: true });
    this.light = this.target(288, 216, {});
    this.trail = this.target(2048, 1536, { plain: true });
    this.clearTrail();
    this.points = this.dynamic(9000);
    this.lamps = this.dynamic(500);
    this.prints = this.dynamic(3000);
    this.discs = this.dynamic(2500);
    this.blobs = this.target(1152, 864, { plain: true });
    this.wide = 0;
    this.fall = [0.8, 0, -0.5];
    this.meshes = new Map();
    this.paper = gl.createTexture();
    this.sizes = new Map();
    this.dofOn = true;
    this.eye = null;
    this.reach = Infinity;
    this.downVP = mat.mul(
      mat.ortho(FIELD[0] / 2, -FIELD[1] / 2, 0, 40),
      mat.view([1, 0, 0], [0, 0, -1], [0, -1, 0], [0, 25, 0]),
    );
  }
  program(vs: string, fs: string): Program {
    const gl = this.gl,
      p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as [number, string][]) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(s)!);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(p)!);
    const u: Program['u'] = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i)!,
        name = a.name.replace('[0]', '');
      u[name] = { at: gl.getUniformLocation(p, a.name), type: a.type };
    }
    return { p, u };
  }
  use(prog: Program, values: Uniforms) {
    this.gl.useProgram(prog.p);
    this.now = prog;
    this.set(values);
  }
  set(values: Uniforms) {
    const gl = this.gl;
    for (const k in values) {
      const u = this.now.u[k];
      if (!u) continue;
      const v = values[k];
      if (u.type === gl.FLOAT) gl.uniform1f(u.at, v as number);
      else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, v as Float32List);
      else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, v as Float32List);
      else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v as Float32List);
      else if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.at, false, v as Float32List);
      else gl.uniform1i(u.at, v as number);
    }
  }
  bind(unit: number, tex: WebGLTexture) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }
  target(
    w: number,
    h: number,
    {
      depthTex = false,
      depth = false,
      mips = false,
      plain = false,
      withDepth = false,
    }: {
      depthTex?: boolean;
      depth?: boolean;
      mips?: boolean;
      plain?: boolean;
      withDepth?: boolean;
    },
  ): Target {
    const gl = this.gl,
      t = { w, h, fb: gl.createFramebuffer() } as Target;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    const make = (int: number, fmt: number, type: number, filter: number) => {
      const x = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, null);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        mips ? gl.LINEAR_MIPMAP_LINEAR : filter,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    };
    if (depthTex) {
      t.tex = make(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.tex, 0);
      gl.drawBuffers([gl.NONE]);
      return t;
    }
    t.tex =
      this.hdr && !plain
        ? make(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR)
        : make(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (withDepth) {
      t.z = make(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.z, 0);
    }
    if (depth) {
      t.rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.rb);
    }
    return t;
  }
  buffers(w: number, h: number): Buffers {
    const old = this.sizes.get('s');
    if (old && old.w === w && old.h === h) return old;
    const gl = this.gl;
    if (old) {
      for (const t of [old.a, old.blur, ...old.chain]) {
        gl.deleteFramebuffer(t.fb);
        gl.deleteTexture(t.tex);
        if (t.z) gl.deleteTexture(t.z);
      }
      gl.deleteFramebuffer(old.ms);
      old.rbs.forEach((r) => gl.deleteRenderbuffer(r));
    }
    const s: Buffers = {
      w,
      h,
      a: this.target(w, h, { withDepth: true }),
      blur: this.target(Math.max(2, w >> 1), Math.max(2, h >> 1), {}),
      chain: [],
      ms: gl.createFramebuffer(),
      rbs: [],
    };
    for (let i = 1; i < 7; i++)
      s.chain.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i), {}));
    const fmt = this.hdr ? gl.RGBA16F : gl.RGBA8,
      n = Math.min(
        4,
        Math.max(0, ...gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES)),
      );
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.ms);
    for (const [f, at] of [
      [fmt, gl.COLOR_ATTACHMENT0],
      [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ]) {
      const r = gl.createRenderbuffer();
      s.rbs.push(r);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    }
    this.sizes.set('s', s);
    return s;
  }

  // A mesh and room for `max` copies of it. `clear` ones are drawn last, see-through. `p1`, `p2`: what its moving parts turn about.
  mesh(
    name: string,
    data: Float32Array<ArrayBuffer>,
    {
      max = 1,
      clear = false,
      shadow = true,
      p1 = [0, 0, 0],
      p2 = [0, 0, 0],
      late = false,
      whole = false,
      far,
    }: Partial<Pick<Mesh, 'max' | 'clear' | 'shadow' | 'p1' | 'p2' | 'late' | 'whole'>> & {
      /** The same thing with fewer corners. */
      far?: Float32Array<ArrayBuffer>;
    } = {},
  ): Mesh {
    const gl = this.gl,
      ibuf = gl.createBuffer(),
      fill = (corners: Float32Array<ArrayBuffer>) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        return buf;
      },
      join = (buf: WebGLBuffer) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        for (let i = 0; i < 4; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
        for (let i = 0; i < 4; i++) {
          gl.enableVertexAttribArray(4 + i);
          gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
          gl.vertexAttribDivisor(4 + i, 1);
        }
        gl.bindVertexArray(null);
        return vao;
      };
    gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ARRAY_BUFFER, max * FLOATS * 4, gl.DYNAMIC_DRAW);
    const buf = fill(data),
      vao = join(buf),
      o = { max, clear, shadow, p1, p2, late, whole };
    let side = 0,
      tall = 0;
    for (let i = 0; i < data.length; i += STRIDE) {
      side = Math.max(side, Math.hypot(data[i], data[i + 2]));
      tall = Math.max(tall, data[i + 1]);
    }
    const m: Mesh = {
      name,
      wide: side,
      tall,
      vao,
      ibuf,
      count: data.length / STRIDE,
      data: new Float32Array(max * FLOATS),
      n: 0,
      ...o,
    };
    if (far) {
      m.far = this.mesh(`${name} far`, far, o);
      m.plain = { vao: join(fill(far)), count: m.far.count };
    }
    this.meshes.set(name, m);
    return m;
  }
  /** What the camera sees from now on. `put` leaves out what is out of sight, and draws what is far away with fewer corners. */
  aim(cam: Lens | null, wide = 0) {
    this.eye = cam;
    this.wide = wide;
    this.reach = cam ? this.canvas.height / (2 * cam.tan[1] * CLOSE) : Infinity;
  }
  /** How far it is from the eye, or null if neither it nor its shadow is in the picture. */
  deep(x: number, y: number, z: number) {
    const c = this.eye;
    if (!c) return 0;
    const dx = x - c.pos[0],
      dy = y - c.pos[1],
      dz = z - c.pos[2],
      on = (v: Vec3) => dx * v[0] + dy * v[1] + dz * v[2],
      d = on(c.F),
      room = 4.5;
    return d > -room &&
      Math.abs(on(c.R)) < Math.max(0, d) * c.tan[0] + room &&
      Math.abs(on(c.U)) < Math.max(0, d) * c.tan[1] + room
      ? d
      : null;
  }
  reset() {
    for (const m of this.meshes.values()) m.n = 0;
    this.points.n = this.lamps.n = this.discs.n = 0;
  }
  // q is a quaternion
  put(
    name: string,
    x: number,
    y: number,
    z: number,
    s: number,
    qx: number,
    qy: number,
    qz: number,
    qw: number,
    a = 0,
    b = 0,
    glow = 0,
    flash = 0,
    r = 1,
    g = 1,
    bl = 1,
    t = 1,
  ) {
    let m = this.meshes.get(name);
    if (!m) return;
    const deep = m.whole ? (this.eye?.dist ?? 0) : this.deep(x, y, z);
    if (deep === null) return;
    if (this.wide && m.shadow && !m.clear && !m.whole) {
      const long = Math.min(m.tall, 1.2) * s * 0.4;
      this.add(
        this.discs,
        x + this.fall[0] * long,
        0,
        z + this.fall[2] * long,
        (m.wide * 2.2 + m.tall * 0.5) * s,
        0.85,
        0,
        0,
        0.3,
      );
    }
    if (m.far && deep > this.reach) m = m.far;
    if (m.n >= m.max) return;
    const d = m.data,
      o = m.n++ * FLOATS;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = s;
    d[o + 4] = qx;
    d[o + 5] = qy;
    d[o + 6] = qz;
    d[o + 7] = qw;
    d[o + 8] = a;
    d[o + 9] = b;
    d[o + 10] = glow;
    d[o + 11] = flash;
    d[o + 12] = r;
    d[o + 13] = g;
    d[o + 14] = bl;
    d[o + 15] = t;
  }
  stand(
    name: string,
    x: number,
    y: number,
    z: number,
    turn = 0,
    s = 1,
    glow = 1,
    tint: number[] = [1, 1, 1],
    alpha = 1,
    a = 0,
    b = 0,
    flash = 0,
  ) {
    this.put(
      name,
      x,
      y,
      z,
      s,
      0,
      Math.sin(turn / 2),
      0,
      Math.cos(turn / 2),
      a,
      b,
      glow,
      flash,
      tint[0],
      tint[1],
      tint[2],
      alpha,
    );
  }
  dynamic(max: number): Cloud {
    const gl = this.gl,
      data = new Float32Array(max * 8),
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    }
    gl.bindVertexArray(null);
    return { vao, buf, data, n: 0, max };
  }
  add(
    list: Cloud,
    x: number,
    y: number,
    z: number,
    s: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ) {
    if (list.n >= list.max) return;
    const o = list.n++ * 8,
      d = list.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = s;
    d[o + 4] = r;
    d[o + 5] = g;
    d[o + 6] = b;
    d[o + 7] = a;
  }
  upload(d: Cloud) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, d.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data, 0, d.n * 8);
  }
  setPaper(cv: HTMLCanvasElement) {
    const gl = this.gl;
    this.bind(7, this.paper);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const far = gl.getExtension('EXT_texture_filter_anisotropic');
    if (far) gl.texParameterf(gl.TEXTURE_2D, far.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  begin(t: WebGLFramebuffer | null, w: number, h: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t);
    gl.viewport(0, 0, w, h);
  }
  full() {
    const gl = this.gl;
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  sheets(which: (m: Mesh) => boolean, plain: (m: Mesh) => boolean = () => false) {
    const gl = this.gl;
    for (const m of this.meshes.values()) {
      if (!m.n || !which(m)) continue;
      this.set({ uP1: m.p1, uP2: m.p2 });
      const { vao, count } = (plain(m) && m.plain) || m;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, count, m.n);
    }
  }

  // ---------- the snow remembers ----------
  clearTrail() {
    const gl = this.gl;
    this.begin(this.trail.fb, 2048, 1536);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  stamp(snowfall: number) {
    const gl = this.gl,
      T = this.trail;
    if (!this.prints.n && !snowfall) return;
    this.begin(T.fb, T.w, T.h);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    if (snowfall) {
      gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.use(this.flat, { uFill: [snowfall / 255, snowfall / 255, 0, 0] });
      this.full();
      gl.blendEquation(gl.FUNC_ADD);
    }
    if (this.prints.n) {
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.upload(this.prints);
      this.use(this.print, { uVP: this.downVP, uScale: T.w / FIELD[0] });
      gl.bindVertexArray(this.prints.vao);
      gl.drawArrays(gl.POINTS, 0, this.prints.n);
      gl.blendEquation(gl.FUNC_ADD);
      this.prints.n = 0;
    }
    gl.disable(gl.BLEND);
  }

  draw(
    scene: Scene,
    cam: Lens,
    { w = this.canvas.width, h = this.canvas.height }: { w?: number; h?: number } = {},
  ) {
    const gl = this.gl,
      S = this.buffers(w, h),
      L = scene.light,
      portrait = scene.portrait ? 1 : 0;
    for (const m of this.meshes.values())
      if (m.n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, m.ibuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data, 0, m.n * FLOATS);
      }
    const sun = norm(L.sun),
      sF = sun.map((v) => -v) as Vec3,
      sR = norm(crs(sF, [0, 1, 0])),
      sU = crs(sR, sF),
      reach = portrait ? 2.5 : Math.min(34, Math.max(6, cam.dist * 0.95)),
      SZ = this.shadowSize;
    const mid: Vec3 = portrait
        ? [0, 0, 0]
        : [cam.target[0] - cam.F[0] * -reach * 0.12, 0, cam.target[2] - cam.F[2] * -reach * 0.12],
      texel = (reach * 2) / SZ,
      a = sR.reduce((n, v, i) => n + v * mid[i], 0),
      b = sU.reduce((n, v, i) => n + v * mid[i], 0),
      da = Math.round(a / texel) * texel - a,
      db = Math.round(b / texel) * texel - b;
    const eye = mid.map((v, i) => v + sR[i] * da + sU[i] * db + sun[i] * 45) as Vec3,
      sunVP = mat.mul(mat.ortho(reach, reach, 1, 100), mat.view(sR, sU, sF, eye));
    const base = {
      uCam: cam.pos,
      uSun: sun,
      uSunCol: L.sunCol,
      uAmbS: L.ambS,
      uAmbG: L.ambG,
      uRoom: L.room,
      uTime: scene.time,
      uNight: L.night,
      uPortrait: portrait,
    };
    if (!portrait) this.fall = [-sun[0] / sun[1], 0, -sun[2] / sun[1]];
    this.stamp(scene.snowfall ?? 0);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    const casts = (m: Mesh) => !m.clear && m.shadow,
      wide = portrait ? 0 : this.wide;
    // Looking at the whole board, everything has a round shadow instead of its own. That saves drawing it all twice more.
    if (wide < 1) {
      this.begin(this.shadow.fb, SZ, SZ);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      this.use(this.depth, { uVP: sunVP, uTime: scene.time });
      // The ground has to be the same as in the picture, or it would lie in its own shadow.
      this.sheets(casts, (m) => !m.whole && cam.dist > 14);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (wide > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.begin(this.blobs.fb, this.blobs.w, this.blobs.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.upload(this.discs);
      this.use(this.print, { uVP: this.downVP, uScale: this.blobs.w / FIELD[0] });
      gl.bindVertexArray(this.discs.vao);
      gl.drawArrays(gl.POINTS, 0, this.discs.n);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
    if (wide < 1 && !portrait) {
      this.begin(this.height.fb, this.height.w, this.height.h);
      gl.clearColor(-2, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.use(this.depth, { uVP: this.downVP, uTime: scene.time });
      this.sheets(casts, () => true);
      this.bind(0, this.height.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (!portrait) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.begin(this.light.fb, 288, 216);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.upload(this.lamps);
      this.use(this.glow, { uVP: this.downVP, uScale: 288 / FIELD[0] });
      gl.bindVertexArray(this.lamps.vao);
      gl.drawArrays(gl.POINTS, 0, this.lamps.n);
    }
    this.begin(S.ms, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false);
    this.use(this.room, {
      ...base,
      uF: cam.F,
      uR: cam.R,
      uU: cam.U,
      uTan: cam.tan,
      uCard: scene.portrait ?? [0, 0, 0],
    });
    this.full();
    gl.depthMask(true);
    this.bind(1, this.shadow.tex);
    this.bind(2, this.height.tex);
    this.bind(3, this.light.tex);
    this.bind(4, this.trail.tex);
    this.bind(5, this.paper);
    this.bind(6, this.blobs.tex);
    this.use(this.solid, {
      ...base,
      uVP: cam.vp,
      uSunVP: sunVP,
      uShadow: 1,
      uHeight: 2,
      uGlow: 3,
      uTrail: 4,
      uPaper: 5,
      uBlobs: 6,
      uWide: wide,
      uFine: portrait ? 1 : clamp((h / (2 * cam.tan[1] * cam.dist) - 36) / 20),
      uSoft: Math.max(1.2 / SZ, 0.055 / reach / 2),
    });
    this.sheets((m) => !m.clear);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.sheets((m) => m.clear && !m.late);
    gl.disable(gl.DEPTH_TEST);
    this.sheets((m) => m.late);
    gl.enable(gl.DEPTH_TEST);
    this.upload(this.points);
    this.use(this.point, { uVP: cam.vp, uScale: h / (2 * cam.tan[1]) });
    gl.bindVertexArray(this.points.vao);
    gl.drawArrays(gl.POINTS, 0, this.points.n);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, S.ms);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, S.a.fb);
    gl.blitFramebuffer(
      0,
      0,
      w,
      h,
      0,
      0,
      w,
      h,
      gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
      gl.NEAREST,
    );

    const dof = this.dofOn && !portrait && scene.lensing! > 0.06;
    if (dof) {
      this.begin(S.blur.fb, S.blur.w, S.blur.h);
      this.bind(0, S.a.tex);
      this.bind(6, S.a.z!);
      this.use(this.dof, {
        uTex: 0,
        uDepth: 6,
        uPx: [(1 / S.w) * (h / 900), (1 / S.h) * (h / 900)],
        uClip: cam.clip,
        uFocus: scene.focus ?? cam.dist,
        uLens: scene.lensing!,
      });
      this.full();
    }
    let from = S.a;
    S.chain.forEach((t, i) => {
      this.begin(t.fb, t.w, t.h);
      this.bind(0, from.tex);
      this.use(this.down, { uTex: 0, uPx: [1 / from.w, 1 / from.h], uFirst: i ? 0 : 1 });
      this.full();
      from = t;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = S.chain.length - 1; i > 0; i--) {
      const t = S.chain[i - 1],
        s = S.chain[i];
      this.begin(t.fb, t.w, t.h);
      this.bind(0, s.tex);
      this.use(this.up, { uTex: 0, uPx: [1 / s.w, 1 / s.h] });
      this.full();
    }
    gl.disable(gl.BLEND);
    this.begin(null, w, h);
    this.bind(0, S.a.tex);
    this.bind(4, S.chain[0].tex);
    this.bind(6, S.blur.tex);
    this.use(this.screen, {
      uTex: 0,
      uBloom: 4,
      uBlur: 6,
      uTime: scene.time,
      uVig: portrait ? 0.2 : 0.75,
      uDof: dof ? 1 : 0,
      uTrance: portrait ? 0 : (scene.trance ?? 0),
      uGlint: scene.glint ?? 1,
      uAspect: w / h,
    });
    this.full();
    gl.bindVertexArray(null);
  }
}
