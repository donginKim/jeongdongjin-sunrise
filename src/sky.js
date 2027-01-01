import * as THREE from 'three';
// 분(해가 지평선에 걸친 때가 0, 높을수록 큼): 하늘 위, 중간, 수평선, 바다 가까이, 바다 깊이, 별
const KEYS = [
  [-90, '060a1c', '0b1230', '16223f', '0c1630', '050918', 1],
  [-45, '0d173c', '202b58', '5a4468', '1c2646', '080e24', .8],
  [-25, '1c2c60', '4d4576', 'c8625c', '3c3a60', '101834', .3],
  [-8, '294480', '8d6088', 'f58a52', '6d5064', '182444', 0],
  [2, '305898', 'bb7a88', 'ffa856', '8a5d62', '1b3156', 0],
  [14, '356aa8', 'b79aa0', 'ffc884', '7c7476', '1d4468', 0],
  [35, '3272ae', '7fa6c8', 'f2d9b4', '55829c', '1a4e74', 0],
  [85, '2f74bd', '78add8', 'cfe0ea', '4a8fae', '145a86', 0],
  [165, '2a6fbe', '6fabdf', 'c4dcec', '3f8fb2', '105684', 0]
];
const COL = KEYS.map(k => k.slice(1, 6).map(h => new THREE.Color('#' + h)));
const clamp = THREE.MathUtils.clamp;
export const U = {
  uT: { value: 0 }, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
  uNear: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uStar: { value: 1 }, uDawn: { value: 0 },
  uNight: { value: 1 }, uSun: { value: new THREE.Vector3(0, -1, 0) }, uSunUp: { value: 0 }, uDay: { value: 0 }, uLand: { value: null }
};
const LAT = 37.689, LON = 129.0345, rad = Math.PI / 180;
// 그 시각 정동진에서 보이는 해의 실제 높이와 방위(도). 대기 굴절까지 더한다
export function sunAt(ms) {
  const n = ms / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * n) * rad, L = 280.459 + .98564736 * n;
  const l = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - 3.6e-7 * n) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const H = (280.46062 + 360.98564737 * n + LON) * rad - ra, p = LAT * rad;
  const a = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)) / rad;
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H)) / rad;
  const b = Math.max(a, -1), bend = 1.02 / Math.tan((b + 10.3 / (b + 5.11)) * rad) / 60 * clamp((a + 5) / 4, 0, 1);
  return { alt: a + bend, az: (az + 360) % 360 };
}
export function setTime(ms, t) {
  U.uT.value = t;
  const { alt, az } = sunAt(ms), m = (alt + .27) / .173; // 하늘빛은 해의 높이로 정한다. m은 해가 0.173도 움직이는 시간(약 1분)이다
  const k = clamp(m, KEYS[0][0], KEYS.at(-1)[0]);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] < k) i++;
  const f = (k - KEYS[i][0]) / (KEYS[i + 1][0] - KEYS[i][0]);
  [U.uTop, U.uMid, U.uHor, U.uNear, U.uDeep].forEach((u, j) => u.value.lerpColors(COL[i][j], COL[i + 1][j], f));
  U.uStar.value = KEYS[i][6] + (KEYS[i + 1][6] - KEYS[i][6]) * f;
  U.uDawn.value = clamp((m + 42) / 42, 0, 1);
  U.uNight.value = 1 - clamp((m + 28) / 34, 0, 1);
  U.uDay.value = THREE.MathUtils.smoothstep(alt, 4, 17);
  // 방위와 높이는 실제 값이다. 해를 4배쯤 크게 그리므로, 달력의 일몰 순간에 낮은 언덕 너머로 다 사라지도록 아주 조금만 옮긴다
  const h = (alt - .67 * (1 - THREE.MathUtils.smoothstep(alt, 0, 5))) * rad, z = az * rad;
  U.uSun.value.set(Math.sin(z) * Math.cos(h), Math.sin(h), -Math.cos(z) * Math.cos(h));
  U.uSunUp.value = clamp((m + .5) / 9, 0, 1);
}
export const NOISE = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
export const SKY = /* glsl */`
uniform float uT,uStar,uDawn,uNight,uSunUp,uDay;uniform vec3 uTop,uMid,uHor,uNear,uDeep,uSun;
vec3 skyBase(vec3 d){
 float h=max(d.y,0.);
 vec3 c=mix(uHor,uMid,smoothstep(0.,.24,h));c=mix(c,uTop,smoothstep(.1,.56,h));
 vec2 a=normalize(d.xz+1e-5),b=normalize(uSun.xz+1e-5);float s=dot(a,b)*.5+.5;
 vec3 far=mix(uMid,uTop,.45+.4*smoothstep(0.,.5,h));
 c=mix(far,c,mix(1.,smoothstep(.05,.95,s),uDawn*.85));
 float g=max(dot(d,normalize(vec3(uSun.x,max(uSun.y,.004),uSun.z))),0.);
 vec3 w=mix(vec3(1.,.28,.12),vec3(1.,.62,.28),uSunUp);w=mix(w,vec3(.75,.78,.72),uDay);
 c+=w*uDawn*(pow(g,5.)*.13+pow(g,40.)*.22+pow(g,420.)*.5*(.25+.75*uSunUp));
 return c;}
`;
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=(projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.)).xyww;}',
    fragmentShader: NOISE + SKY + /* glsl */`
varying vec3 vD;
void main(){
 vec3 d=normalize(vD);vec3 c=skyBase(d);
 if(uStar>.01&&d.y>0.){ // 별
  vec2 q=vec2(atan(d.z,d.x)*90.,asin(d.y)*110.);vec2 i=floor(q);float r=h21(i);
  vec2 o=fract(q)-.5-(vec2(h21(i+3.),h21(i+9.))-.5)*.6;
  float tw=.65+.35*sin(uT*(1.+3.*h21(i+5.))+r*40.);
  c+=vec3(.9,.95,1.)*step(.86,r)*smoothstep(.13*r,0.,length(o))*tw*uStar*smoothstep(0.,.25,d.y)*1.3;}
 // 해
 float a=acos(clamp(dot(d,uSun),-1.,1.));
 vec3 sc=mix(vec3(1.5,.16,.03),vec3(1.9,1.35,.7),smoothstep(0.,.12,uSun.y));sc=mix(sc,vec3(2.2,2.1,1.9),uDay);
 float disc=smoothstep(.0205,.0193,a);
 // 두 겹의 구름이 서로 다른 속도로 흐른다
 if(d.y>.004){
  vec2 p=d.xz/(d.y+.09);
  float n=fbm(p*vec2(.55,1.5)+vec2(uT*.006,uT*.002)),n2=fbm(p*1.9-vec2(uT*.011,0.)+n*1.5);
  float cv=smoothstep(.5,.82,n*.72+n2*.36)*smoothstep(.004,.07,d.y)*(1.-smoothstep(.55,.95,d.y)*.6);
  float to=max(dot(d,normalize(uSun+vec3(0,.03,0))),0.);
  float n3=fbm(p*vec2(.55,1.5)+vec2(uT*.006,uT*.002)+normalize(uSun.xz)*.16);
  float lit=clamp((n-n3)*2.6+.45,0.,1.);
  vec3 dk=mix(uTop*.75,uMid*.62,.55),br=mix(uHor*1.05,mix(vec3(1.,.55,.36),vec3(1.),uDay),.35)*(.45+.75*pow(to,3.));
  vec3 cc=mix(dk,br+dk*.3,lit*uDawn);
  c=mix(c,cc,cv*.8);disc*=1.-cv*.3;}
 c=mix(c,sc,disc*step(0.,d.y));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}
