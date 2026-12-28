// 色は画面の値(sRGB)のまま扱う。写真と画面の色を、元の画像と 1 段も変えないため。
export const OCC = 14;

// 影: 影を落とす物(紙と箱)を式で持ち、点ごとに「光の窓」がどれだけ隠れるかを計算する。
// 影の絵(シャドウマップ)を使わないので、ざらつかず、浮いた高さに応じて縁がぼける。
const light = /* glsl */`
#define OCC ${OCC}
uniform int uOccN; uniform mat4 uOccM[OCC]; uniform vec4 uOccS[OCC]; uniform vec4 uOccB[OCC];
const vec3 LD = vec3(-.3718, .5312, .7613);
float cdf(float x){ x = clamp(x*.5+.5, 0., 1.); return x*x*(3.-2.*x); }
float box(vec2 p, vec2 h, float w){ return (cdf((p.x+h.x)/w)-cdf((p.x-h.x)/w))*(cdf((p.y+h.y)/w)-cdf((p.y-h.y)/w)); }
float sdr(vec2 p, vec2 h, float r){ vec2 q = abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
// x = 窓の光、y = まわりの光
vec2 shade(vec3 P, int self){
  vec2 l = vec2(1.);
  for (int i = 0; i < OCC; i++) {
    if (i >= uOccN) break;
    vec4 S = uOccS[i], B = uOccB[i];
    if (int(B.w) == self) continue;
    mat4 M = uOccM[i]; vec3 p = (M*vec4(P,1.)).xyz;
    if (S.z > 0.) {
      float T = B.x, g = -T-p.z; if (g < 0.) continue;
      vec3 d = mat3(M)*LD; float tb = g/d.z, tt = (T-p.z)/d.z, w = .05+(tb*.6+tt*.4)*.42; vec2 far = S.xy+tt+w;
      if (abs(p.x) > far.x || abs(p.y) > far.y) continue;
      float e = min(sdr(p.xy+d.xy*tb,S.xy,S.z), sdr(p.xy+d.xy*tt,S.xy,S.z));
      l.x *= 1.-S.w*cdf(-e/w);
      l.y *= 1.-S.w*.62*cdf(-(sdr(p.xy,S.xy,S.z)-.08)/(.22+g*1.5));
    } else {
      if (p.z > .6) continue;                                        // この紙より上にある点には、影は落ちない
      vec3 d = mat3(M)*LD; if (d.z < .08) continue;
      float t = -p.z/d.z, L = dot(abs(B.xy),S.xy); vec2 q = p.xy+d.xy*t;
      float s = clamp(dot(q,B.xy),-L,L); t += .5*B.z*s*s/d.z; q = p.xy+d.xy*t;   // 曲がりは紙の中だけ
      if (t > .004) { float w = .035+t*.4; if (abs(q.x) < S.x+w && abs(q.y) < S.y+w) l.x *= 1.-S.w*box(q,S.xy,w)*smoothstep(.004,.05,t); }
      s = clamp(dot(p.xy,B.xy),-L,L); float a = -p.z+.5*B.z*s*s;
      if (a > .004 && a < 6.) { float w = .1+a*1.1; if (abs(p.x) < S.x+.03+w && abs(p.y) < S.y+.03+w) l.y *= 1.-S.w*.55*box(p.xy,S.xy+.03,w)*exp(-a*.7)*smoothstep(.004,.04,a); }
    }
  }
  return l;
}
float lit(vec3 P, int self){ vec2 l = shade(P,self); return 1.-(1.-l.x)*.62-(1.-l.y)*.38; }
`;

const env = /* glsl */`
const vec3 WF = vec3(-.5498,.6198,.5598), WR = vec3(-.7481,-.6636,0.), WU = vec3(.3715,-.4188,.8286);
// 映り込み: 左上の大きな窓・右の細い光・上の明るい天井・下の机
vec3 studio(vec3 r, float rough, vec3 desk){
  vec3 c = mix(desk*.5, vec3(.34,.35,.36), smoothstep(-.35,.3,r.z)) + .22*smoothstep(.2,1.,r.z);
  float f = dot(r,WF), e = .05+rough;
  if (f > .02) { vec2 w = vec2(dot(r,WR),dot(r,WU))/f; float a = (cdf((w.x+.62)/e)-cdf((w.x-.62)/e))*(cdf((w.y+.75)/e)-cdf((w.y-.75)/e)); c += 2.3*a; }
  c += .42*smoothstep(-.15,.95,f)*smoothstep(-.3,.25,r.z);
  c += .5*smoothstep(.925-rough*.2,1.,dot(r,vec3(-.301,.361,.883)));                 // 真上の少し左の、大きな灯り(写真のつや)
  float s = dot(r, vec3(.9186,-.2796,.2796)); c += .75*smoothstep(1.-.16-rough*.5, 1.-.02, s);
  return c;
}
`;

const head = /* glsl */`precision highp float; precision highp int;`;
export const FRAG = { head, light, env };

// ---- 机(影だけを透明な絵として描く。枠の色は CSS のまま見える) ----
export const deskV = /* glsl */`${head}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; out vec3 vP;
void main(){ vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
export const deskF = /* glsl */`${head}${light}
uniform vec3 uSh; uniform vec2 uRes; uniform float uShK; in vec3 vP; out vec4 o;
void main(){
  vec2 e = min(gl_FragCoord.xy,uRes-gl_FragCoord.xy)/uRes.y;   // 枠の縁で影が切れて見えないよう、縁に向けて消す
  float k = (1.-lit(vP,-1))*uShK*smoothstep(0.,.035,min(e.x,e.y)); o = vec4(uSh*k,k);
}`;

// ---- 写真 1 枚。紙の曲がりは、向き uDir に沿った断面(uProf)で決める(紙は 1 方向にしか曲がらない) ----
export const sheetV = /* glsl */`${head}
uniform mat4 uM, viewMatrix, projectionMatrix; uniform vec2 uSize, uDir; uniform float uS; uniform vec3 uProf[17]; uniform mat4 uClipM; uniform float uFlat;
in vec2 position; out vec2 vUv, vL, vB; out vec3 vP, vN, vC;
void main(){
  vec2 p = position*uSize; float s = dot(p,uDir), t = dot(p,vec2(-uDir.y,uDir.x));
  float f = clamp(s/uS*.5+.5,0.,1.)*16.; int i = min(int(f),15); float x = f-float(i), h = uS/8.;
  vec3 a = uProf[i], b = uProf[i+1]; vec2 ta = vec2(cos(a.z),sin(a.z))*h, tb = vec2(cos(b.z),sin(b.z))*h;
  float x2 = x*x, x3 = x2*x; vec2 r = (2.*x3-3.*x2+1.)*a.xy+(x3-2.*x2+x)*ta+(3.*x2-2.*x3)*b.xy+(x3-x2)*tb; float th = mix(a.z,b.z,x);
  vec4 w = uM*vec4(uDir*r.x+vec2(-uDir.y,uDir.x)*t, r.y, 1.);
  vP = w.xyz; vN = mat3(uM)*vec3(-uDir*sin(th),cos(th)); vL = p; vB = abs(uDir.x) > abs(uDir.y) ? vec2(p.x,-p.y) : vec2(-p.x,p.y); vUv = vec2(position.x+.5,.5-position.y); vC = (uClipM*w).xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
  // 机に重ねた写真どうしは、めくれた角が突き抜けないよう、平らな板の前後で決める
  if (uFlat > 0.) { vec4 f = projectionMatrix*viewMatrix*vec4(w.xy,uFlat,1.); gl_Position.z = f.z/f.w*gl_Position.w; }
}`;
export const sheetF = /* glsl */`${head}${light}${env}
uniform sampler2D uTex, uBack; uniform vec4 uRect, uClip; uniform vec3 uCam, uDesk; uniform vec2 uSize, uClipT; uniform float uPaper, uClipK, uFade, uEdge, uFlash; uniform vec3 uTint; uniform int uId;
in vec2 vUv, vL, vB; in vec3 vP, vN, vC; out vec4 o;
void main(){
  float al = uFade;
  if (uClipK > .5) { float d = max(sdr(vC.xy-uClip.xy,uClip.zw,uClipT.x), vC.y-uClipT.y); al *= clamp(.5-d/max(fwidth(d),1e-5),0.,1.); if (al < .004) discard; }
  vec3 n = normalize(vN), V = normalize(uCam-vP); bool front = gl_FrontFacing; if (!front) n = -n;
  vec2 uv = uRect.xy+vUv*uRect.zw; vec3 tx = texture(uTex,vec2(uv.x,1.-uv.y)).rgb;
  vec3 bk = texture(uBack,vB/vec2(3.6,2.4)).rgb;   // 飛ぶ向きを軸に裏返るので、印が正しい向きで見える
  vec3 c = front ? tx : bk;
  float dif = clamp(.60+.40*dot(n,LD)/LD.z, .58, 1.06), sh = lit(vP,uId);
  c *= mix(1.,dif,uPaper);
  c *= mix(mix(uTint,vec3(.52,.57,.60),uPaper),vec3(1.),sh);
  vec3 r = reflect(-V,n); float fr = .05+.55*pow(1.-max(dot(n,V),0.),4.);
  vec3 g = studio(r,.16,uDesk); c += (1.-min(c,1.))*uPaper*(front?1.:.5)*min(fr*1.7*max(g-1.12,0.),.10)*sh;   // 明るい所は白く飛ばさない
  vec2 e = uSize*.5-abs(vL); float ed = 1.-smoothstep(.6,1.,min(e.x,e.y)/mix(.016,.034,uEdge)); c = mix(c,vec3(.98),ed*uPaper*mix(.45,.95,uEdge)); c = mix(c,vec3(1.),uFlash);
  o = vec4(c*al,al);
}`;

// ---- スマホ ----
export const solidV = /* glsl */`${head}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position, normal; out vec3 vP, vN, vL, vM;
void main(){ vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; vL = position; vM = normal; vN = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*viewMatrix*w; }`;
export const metalF = /* glsl */`${head}${light}${env}
uniform vec3 uCam, uDesk, uBase; uniform float uRough; uniform int uId; in vec3 vP, vN, vL, vM; out vec4 o;
void main(){
  vec3 n = normalize(vN), V = normalize(uCam-vP), r = reflect(-V,n); float fr = pow(1.-max(dot(n,V),0.),5.);
  vec3 c = studio(r,uRough,uDesk*uDesk)*mix(uBase,vec3(1.),fr*.6)*lit(vP,uId);
  o = vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
}`;
export const screenF = /* glsl */`${head}${light}${env}
uniform sampler2D uIg, uClock; uniform vec3 uCam, uDesk; uniform float uK, uTime, uFeed, uCount; uniform int uId; in vec3 vP, vN, vL, vM; out vec4 o;
void main(){
  vec2 px = vec2(vL.x/uK+603., 1311.-vL.y/uK); float d = sdr(px-vec2(603.,1311.),vec2(603.,1311.),172.), m = clamp(.5-d/max(fwidth(d),1e-5),0.,1.);
  // 送った時: 上の帯は動かず、自己紹介は上へ抜け、升の印の段は上の帯の下で止まる
  float tab = max(1402.-uFeed,340.), y = px.y < 340. ? px.y : px.y < tab ? px.y+uFeed : 1402.+px.y-tab, top = tab+141.;
  vec3 ui = textureGrad(uIg,vec2(px.x/1206.,1.-clamp(y,0.,1541.)/1543.),dFdx(px)/vec2(1206.,-1543.),dFdy(px)/vec2(1206.,-1543.)).rgb;
  // 時計: 画面の「9:41」の所に、今の時刻の絵を重ねる
  vec2 k = (px-vec2(88.,58.))/vec2(190.,80.); if (uTime > .5 && k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) ui = textureGrad(uClock,vec2(k.x,1.-k.y),dFdx(px)/vec2(190.,-80.),dFdy(px)/vec2(190.,-80.)).rgb;
  vec2 g = vec2(mod(px.x,403.),mod(px.y+uFeed-1545.,536.)); vec3 grid = mix(vec3(1.),vec3(.93),step(1.,g.x)*step(g.x,399.)*step(1.,g.y)*step(g.y,532.));
  ui = mix(ui,floor(px.x/403.)+3.*floor((px.y+uFeed-1545.)/536.) < uCount-.5 ? grid : vec3(1.),step(top,px.y));
  float sh = lit(vP,uId); ui *= mix(vec3(.56,.60,.63),vec3(1.),sh);
  vec3 V = normalize(uCam-vP), r = reflect(-V,normalize(vN));
  vec3 bz = vec3(.028,.030,.032)+studio(r,.1,uDesk)*.035;
  o = vec4(mix(bz,ui,m),1.);
}`;
// 下のタブの帯。下の升目をぼかして透かす(写真のごく小さい版を引き伸ばす)
export const tabsF = /* glsl */`${head}${light}
uniform sampler2D uTabs, uA, uB, uC, uA0, uB0, uC0; uniform vec4 uRa, uRb, uRc, uRa0, uRb0, uRc0; uniform float uK, uMix, uRowY; uniform int uId; in vec3 vP, vN, vL, vM; out vec4 o;
vec3 pk(sampler2D t, vec4 r, vec2 px, float c){ vec2 u = clamp(vec2((px.x-c*403.)/400.,(px.y-uRowY)/533.),.02,.98); u = r.xy+u*r.zw; return textureLod(t,vec2(u.x,1.-u.y),6.2).rgb; }
void main(){
  vec2 px = vec2(vL.x/uK+603.,1311.-vL.y/uK), c = px-vec2(603.,2466.5); float d = sdr(c,vec2(538.,89.5),89.5), al = clamp(.5-d/max(fwidth(d),1e-5),0.,1.);
  float a = smoothstep(340.,464.,px.x), b = smoothstep(743.,867.,px.x);
  vec3 n = mix(mix(pk(uA,uRa,px,0.),pk(uB,uRb,px,1.),a),pk(uC,uRc,px,2.),b), n0 = mix(mix(pk(uA0,uRa0,px,0.),pk(uB0,uRb0,px,1.),a),pk(uC0,uRc0,px,2.),b);
  vec3 g = mix(n0,n,uMix); g = mix(g,vec3(.975,.975,.965),.80);
  float p = sdr(px-vec2(1008.,2466.5),vec2(117.,75.5),75.5); g *= 1.-.075*clamp(.5-p/max(fwidth(p),1e-5),0.,1.);
  g = mix(g,vec3(1.),.5*smoothstep(-5.,-1.,d));
  vec4 t = texture(uTabs,vec2((px.x-65.)/1076.,1.-(px.y-2377.)/179.)); g = mix(g,t.rgb,t.a);
  g *= mix(vec3(.56,.60,.63),vec3(1.),lit(vP,uId));
  o = vec4(g*al,al);
}`;
// ガラスの映り込み(足すだけ)
export const glassF = /* glsl */`${head}${light}${env}
uniform vec3 uCam, uDesk; in vec3 vP, vN, vL, vM; out vec4 o;
void main(){ // 窓の光だけ。正面を向いている時は何も足さない(画面の色を変えない)
  vec3 V = normalize(uCam-vP), r = reflect(-V,normalize(vN)); float f = dot(r,WF); if (f < .05) discard; vec2 w = vec2(dot(r,WR),dot(r,WU))/f;
  float a = (cdf((w.x+.62)/.08)-cdf((w.x-.62)/.08))*(cdf((w.y+.75)/.08)-cdf((w.y-.75)/.08)); o = vec4(vec3(.16*a),0.); }`;

// ---- 作家ページの板 ----
export const slabF = /* glsl */`${head}${light}
uniform sampler2D uHead, uBar; uniform vec2 uHalf; uniform float uK, uScroll; uniform int uId; in vec3 vP, vN, vL, vM; out vec4 o;
void main(){
  vec3 c = vec3(1.); float x = (vL.x+uHalf.x)/uK, y = (uHalf.y-vL.y)/uK, g = y-56.+uScroll;
  vec3 b = texture(uBar,vec2(x/1280.,1.-clamp(y,0.,56.)/56.)).rgb, h = texture(uHead,vec2(x/1280.,1.-clamp(g,0.,299.)/300.)).rgb;
  c = y < 56. ? b : (g < 299. ? h : vec3(1.));
  float f = smoothstep(.9,.999,vM.z); vec3 n = normalize(vN); vec3 s = vec3(.93,.95,.96)*(.62+.42*max(dot(n,LD),0.)/LD.z);
  c = mix(s,c,f); float sh = lit(vP,uId); c *= mix(vec3(.64,.69,.74),vec3(1.),sh);
  o = vec4(c,1.);
}`;
