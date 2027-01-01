import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeWeather, wxText } from './weather.js';
import { makeFire } from './fire.js';
import { U, setTime, sunAt, makeSky, NOISE } from './sky.js';
import { makeSea } from './sea.js';
import { loadLand, buildWorld, canvasTex, FACE, SPOT, CAFE } from './land.js';
import { makeCafe, makeHome, makeBar, moveSway } from './rooms.js';
const $ = id => document.getElementById(id), clamp = THREE.MathUtils.clamp, V3 = THREE.Vector3, stage = $('stage'), cv = $('sky');
const SET = Date.UTC(2027, 0, 1, 8, 16), SETMIN = 1036; // 2027-01-01 17:16 한국 시각(정동진의 달력상 일몰), 자정부터의 분
const API = location.hostname.endsWith('.github.io') ? 'https://wishes-production-71634f78.up.railway.app' : '';
const touch = matchMedia('(pointer: coarse)').matches, low = touch || (navigator.hardwareConcurrency || 8) < 5, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NAMES = { beach: '정동진 모래시계 해변', cafe: '해변 카페 통창', home: '우리 집 거실 TV', bar: '동네 술집 TV' };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } };
let mode = 'live', sim = -50, offset = 0, place = NAMES[store('scene')] ? store('scene') : 'beach', ready = false;
const now = () => Date.now() + offset;

// ---------- 소망 ----------
let wishes = [], queue = [], turn = 0, showing = new Set();
const next = () => { const q = queue.shift(); if (q) return q; for (let i = 0; i < wishes.length; i++) { const w = wishes[turn++ % wishes.length]; if (!showing.has(w.id)) return w } };
const put = (id, s) => { if ($(id).textContent !== s) $(id).textContent = s };
const add = l => { const f = l.filter(w => !wishes.some(x => x.id === w.id)); wishes = [...wishes, ...f].slice(-100); return f };
function showList() {
  if (!$('panel').open) return;
  const r = wishes.length ? wishes.toReversed() : [{ text: '아직 소망이 없습니다. 첫 소망을 띄워 주세요.' }];
  $('list').replaceChildren(...r.map(w => { const li = document.createElement('li'); li.textContent = w.text; return li }));
}
let online = 1;
const people = n => { online = n; W?.guests.set(n - 1); put('people', `지금 ${n.toLocaleString('ko')}명이 함께 보고 있습니다`) };
const setWx = w => { weather.set(w); put('wx', wxText(w)) };
function connect() {
  const es = new EventSource(API + '/api/stream'), on = (k, f) => es.addEventListener(k, e => { f(JSON.parse(e.data)); showList() });
  on('init', d => { offset = d.now - Date.now(); wishes = d.wishes; people(d.count); setWx(d.weather || null) });
  on('weather', setWx);
  on('wishes', d => { queue = [...queue, ...add(d)].slice(-40) });
  on('remove', id => { wishes = wishes.filter(w => w.id !== id); queue = queue.filter(w => w.id !== id); if (pend?.w.id === id) pend = null; lamps.forEach(l => { if (l.id === id) l.end() }); crawl = crawl.filter(c => c.id !== id) });
  on('count', people);
  es.onerror = () => { put('people', '소망 서버에 연결하고 있습니다'); if (es.readyState === 2) setTimeout(connect, 3000 + Math.random() * 5000) };
}

// ---------- 그리기 준비 ----------
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false;
const world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .12, 9500), handScene = new THREE.Scene(), handCam = new THREE.PerspectiveCamera(48, 1, .01, 10);
world.fog = new THREE.FogExp2('#000', .00034);
const sky = makeSky(), sea = makeSea(low ? 120 : 190, low ? 150 : 260); world.add(sky, sea);
const fire = makeFire(low); world.add(fire.root);
const weather = makeWeather(low, { ...CAFE, a: FACE }); world.add(weather.root);
const sun = new THREE.DirectionalLight('#fff', 1), hemi = new THREE.HemisphereLight('#fff', '#fff', 1); world.add(sun, sun.target, hemi);
sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 260 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = makeSky(); envScene.add(envSky); let env, envM = 1e9;
function light(m) {
  const d = U.uDawn.value, u = U.uSunUp.value, n = U.uNight.value;
  const y = U.uDay.value; sun.color.setRGB(1, .42 + .36 * u + .17 * y, .2 + .42 * u + .28 * y); sun.intensity = u * 4.2;
  hemi.color.copy(U.uMid.value).lerp(U.uTop.value, .45); hemi.color.r += n * .035; hemi.color.g += n * .05; hemi.color.b += n * .1; hemi.groundColor.copy(U.uHor.value).multiplyScalar(.32); hemi.intensity = 1 + d * 1.5 + n * 1.6;
  world.fog.color.copy(U.uHor.value).lerp(U.uMid.value, .62).multiplyScalar(.9); renderer.toneMappingExposure = 1.12;
  if (Math.abs(m - envM) > 2.2) { envM = m; const old = env; env = pm.fromScene(envScene, .02, .1, 100); world.environment = env.texture; world.environmentIntensity = .6; handScene.environment = env.texture; old?.dispose() }
}

// ---------- 손: 숨쉬기, 걸음, 시선을 따라 조금씩 다르게 움직인다 ----------
const hands = {}, hHemi = new THREE.HemisphereLight('#fff', '#554', 1), hSun = new THREE.DirectionalLight('#fff', 1), hFill = new THREE.DirectionalLight('#fff', .5); handScene.add(hHemi, hSun, hFill, hSun.target);
const HAND = { // 위치, 크기, 회전, 가끔 하는 동작의 위치와 회전
  beach: { k: 'cup', p: [.27, -.225, -.72], s: .165, r: [.12, -.5, .04], a: [.075, -.125, -.5], b: [.55, -.25, .16], steam: [-.095, .125, .02] },
  cafe: { k: 'mug', p: [.285, -.235, -.74], s: .165, r: [.2, -.5, 0], a: [.09, -.13, -.5], b: [.62, -.25, .2], steam: [-.08, .08, .02] },
  home: { k: 'remote', p: [.3, -.235, -.74], s: .155, r: [-.25, -.62, -.12], a: [.2, -.15, -.7], b: [-.5, -.45, .05] },
  bar: { k: 'beer', p: [.3, -.25, -.76], s: .18, r: [.1, -.5, 0], a: [.1, -.12, -.52], b: [.42, -.22, .2] }
};
const steamMat = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uC: { value: new THREE.Color() } }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: NOISE + 'uniform float uT;uniform vec3 uC;varying vec2 v;void main(){vec2 p=v;p.x+=(fbm(vec2(v.y*2.6-uT*.45,uT*.13))-.47)*.75*v.y;float w=.1+.24*v.y;float n=fbm(vec2(p.x*5.,v.y*3.2-uT*.62));float a=exp(-pow((p.x-.5)/w,2.)*1.6)*smoothstep(0.,.1,v.y)*pow(1.-v.y,1.4)*smoothstep(.28,.75,n+.15);gl_FragColor=vec4(uC,a*.55);}' });
const act = { v: 0, to: 0, t: 6, hold: 0, sp: 1 }, lag = { x: 0, y: 0 }, tmp = new V3();
function moveHand(t, dt, walk) {
  for (const k in hands) hands[k].g.visible = k === place;
  const h = hands[place]; if (!h) return; const c = h.c, n = (a, b) => Math.sin(t * a + b) * .5 + Math.sin(t * a * 1.71 + b * 2.3) * .3 + Math.sin(t * a * .43 + b * 5.1) * .45;
  act.t -= dt;
  if (act.t < 0) { if (act.to) { act.to = 0; act.t = 11 + Math.random() * 20; act.sp = .8 + Math.random() * .5 } else { act.to = .82 + Math.random() * .18; act.t = 1.9 + Math.random() * 1.6; act.sp = .75 + Math.random() * .5 } }
  if (still) act.to = 0;
  act.v += clamp(act.to - act.v, -dt * act.sp * .85, dt * act.sp * .85); const e = act.v * act.v * (3 - 2 * act.v), fit = clamp(cam.aspect / 1.5, .5, 1), m = still ? 0 : 1;
  lag.x += (0 - lag.x) * Math.min(1, dt * 7); lag.y += (0 - lag.y) * Math.min(1, dt * 7);
  const bx = Math.cos(bob * .5) * .008 * walk, by = -Math.abs(Math.sin(bob * .5)) * .012 * walk, L = (i, amp, f, ph) => THREE.MathUtils.lerp(c.p[i], c.a[i], e) + n(f, ph) * amp * m;
  h.g.position.set(L(0, .0035, .8, 0) * (e < 1 ? THREE.MathUtils.lerp(fit, 1, e) : 1) + bx - lag.x * .05, L(1, .0045, 1.05, 2) + by + lag.y * .05 + base, L(2, .003, .6, 4) * (2 - THREE.MathUtils.lerp(fit, 1, .4)));
  const q = (i, amp, f, ph) => THREE.MathUtils.lerp(c.r[i], c.b[i], e) + n(f, ph) * amp * m;
  h.g.rotation.set(q(0, .014, .7, 1) - lag.y * .12, q(1, .016, .55, 3) - lag.x * .16, q(2, .012, .9, 5) + bx * 1.4);
  const inn = place === 'home' || place === 'bar', tv = tmp.set(0, .3, -1);
  hHemi.color.copy(inn ? new THREE.Color(place === 'bar' ? '#c98d66' : '#9aa0b4') : hemi.color); hHemi.groundColor.copy(hemi.groundColor); hHemi.intensity = inn ? 1.3 : hemi.intensity * .8 + .25;
  hFill.color.set(inn || place === 'cafe' ? '#ffb878' : '#8fa4d8'); hFill.intensity = inn ? 1.5 : place === 'cafe' ? 1 + U.uNight.value * .8 : .5 + U.uNight.value * 1.1; hFill.position.set(.8, 1.4, .5);
  if (inn) { hSun.color.copy(U.uHor.value); hSun.intensity = .6 + U.uDawn.value * 1.4; hSun.position.copy(tv) } else { hSun.color.copy(sun.color); hSun.intensity = sun.intensity * .8; hSun.position.copy(U.uSun.value).applyQuaternion(cam.quaternion.clone().invert()) }
  steamMat.uniforms.uC.value.copy(U.uMid.value).lerp(new THREE.Color(1, .92, .84), .45);
}

// ---------- 풍등: 소망이 불빛과 함께 하늘로 오른다 ----------
const lampMat = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uP: { value: 0 }, uA: { value: 1 } }, transparent: true, side: 2, toneMapped: false, vertexShader: 'varying vec3 p;varying vec3 n;void main(){p=position;n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: NOISE + 'uniform float uT,uP,uA;varying vec3 p;varying vec3 n;void main(){float f=.86+.14*sin(uT*7.+uP)+.12*sin(uT*13.7+uP*3.)*sin(uT*2.1);float g=exp(-max(p.y,0.)*1.5);float r=smoothstep(.0,.09,abs(fract(atan(p.z,p.x)*.955+.5)-.5));vec3 c=mix(vec3(.62,.13,.03),vec3(1.25,.66,.22),g*f+.12);c*=.72+.28*r;c+=vec3(.12,.05,.01)*fbm(p.xy*9.);c*=.8+.2*abs(n.z);gl_FragColor=vec4(c,uA*.97);\n#include <colorspace_fragment>\n}' });
const lampGeo = new THREE.LatheGeometry([[.3, 0], [.36, .2], [.47, .55], [.5, .85], [.42, 1.1], [.22, 1.24], [0, 1.27]].map(a => new THREE.Vector2(...a)), 24), glowTex = canvasTex(128, 128, c => { const q = c.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,190,110,.9)'); q.addColorStop(.3, 'rgba(255,140,60,.32)'); q.addColorStop(1, 'rgba(255,110,40,0)'); c.fillStyle = q; c.fillRect(0, 0, 128, 128) });
function label(s) {
  const wide = innerWidth < 600 ? 380 : 560;
  const c = document.createElement('canvas'), x = c.getContext('2d'), F = '600 44px "Gowun Dodum","Apple SD Gothic Neo",sans-serif'; x.font = F; const all = x.measureText(s).width, lim = all / Math.ceil(all / wide) * 1.07 + 22, out = [''];
  for (const ch of s) { if (x.measureText(out.at(-1) + ch).width > lim) out.push(''); out[out.length - 1] += ch }
  const w = Math.max(...out.map(l => x.measureText(l).width)) + 64, h = out.length * 58 + 34; c.width = Math.ceil(w); c.height = h; x.font = F;
  x.fillStyle = 'rgba(38,14,12,.72)'; x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, 26); x.fill(); x.fillStyle = '#ffeacb'; x.textAlign = 'center'; x.textBaseline = 'middle'; out.forEach((l, i) => x.fillText(l, w / 2, 17 + 58 * (i + .5) + 2));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { t, w, h };
}
// 소망이 많아도 화면을 덮지 않게, 글씨는 한 번에 몇 개만 잠깐 보인다. 읽을 시간이 지나면 글씨는 사라지고 풍등만 작은 불빛으로 멀어진다
const lamps = [], reading = () => lamps.filter(l => l.on && l.t < l.read + .7).length, readTime = () => queue.length > 6 ? 4 : queue.length ? 5.5 : 8; let lampWait = 1;
// 해가 화면 어디에 있는지. 풍등과 글씨가 그 자리를 덮지 않게 한다
const sunPx = new V3(), lampPx = () => clamp(cv.clientWidth * .021, 14.5, 19) / 44;
function findSun() { cam.updateMatrixWorld(); sunPx.copy(U.uSun.value).multiplyScalar(1000).add(cam.position).project(cam); sunPx.x = (sunPx.x + 1) * cv.clientWidth / 2; sunPx.y = (1 - sunPx.y) * cv.clientHeight / 2; sunPx.on = U.uSun.value.y > -.03 && sunPx.z < 1 }
const focal = () => cv.clientHeight / 2 / Math.tan(cam.fov * Math.PI / 360), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sunAz = () => Math.atan2(-U.uSun.value.x, -U.uSun.value.z);
const clearAng = w => (w * lampPx() / 2 + 34) / focal(); // 글씨 절반 너비에 해의 반지름과 여유를 더한 각도
class Lamp {
  constructor() {
    this.g = new THREE.Group(); this.m = lampMat.clone(); this.m.uniforms.uT = U.uT; this.m.uniforms.uP.value = Math.random() * 9; this.b = new THREE.Mesh(lampGeo, this.m); this.b.renderOrder = 10;
    this.h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.h.position.y = .5; this.h.renderOrder = 9;
    this.s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false })); this.s.renderOrder = 11; this.g.add(this.b, this.h, this.s); this.on = false; this.g.visible = false; world.add(this.g);
  }
  start(w, p) { this.id = w.w.id; this.read = readTime(); this.txt = 1; this.life = this.read + 15 + Math.random() * 6; showing.add(this.id); const l = w.l; this.s.material.map?.dispose(); this.s.material.map = l.t; this.s.material.needsUpdate = true; this.l = l; this.p = p; this.t = 0; this.dim = 1; this.s.material.opacity = this.h.material.opacity = this.m.uniforms.uA.value = 0; this.v = .62 + Math.random() * .3; this.f = Math.random() * 9; this.k = .95 + Math.random() * .35; this.on = this.g.visible = true }
  gone() { // 그래도 해와 겹치면 비켜날 때까지 숨긴다
    if (!sunPx.on && !hnyBox.on) return false; const c = tmp.copy(this.p).project(cam), x = (c.x + 1) * cv.clientWidth / 2, y = (1 - c.y) * cv.clientHeight / 2, k = lampPx(), f = focal() / Math.max(9, cam.position.distanceTo(this.p)), hw = Math.max(this.txt > .02 ? this.l.w * k / 2 : 0, this.k * 1.1 * f), lh = this.txt > .02 ? this.l.h * k : 0;
    if (c.z < 1 && hnyBox.on && Math.abs(hnyBox.x - x) < hnyBox.w / 2 + hw && y - this.k * 1.5 * f < hnyBox.y + hnyBox.h && y + lh > hnyBox.y) return true; // 새해 인사와도 겹치지 않게
    return sunPx.on && c.z < 1 && Math.abs(sunPx.x - x) < hw + 22 && sunPx.y > y - this.k * 2.2 * f - 22 && sunPx.y < y + this.k * .5 * f + lh + 22;
  }
  end() { this.on = this.g.visible = false; if (this.txt) showing.delete(this.id) }
  step(t, dt) {
    if (!this.on) return; this.t += dt; if (this.t > this.life) return this.end(); const p = this.p, f = this.f;
    if (this.txt) { if (queue.length > 6) this.read = Math.min(this.read, Math.max(this.t, 4)); this.txt = clamp((this.read + .7 - this.t) / .7, 0, 1); if (!this.txt) showing.delete(this.id) }
    else { const dx = p.x - cam.position.x, dz = p.z - cam.position.z, q = Math.hypot(dx, dz) || 1, sp = 7 * Math.min(1, (this.t - this.read) / 4) * dt; p.x += dx / q * sp; p.z += dz / q * sp; p.y += sp * .16 }
    // 해와 같은 방향으로 흘러오면 옆으로 비켜난다
    if (sunPx.on && U.uSun.value.y < .5) { const dx = p.x - cam.position.x, dz = p.z - cam.position.z, az = Math.atan2(-dx, -dz), df = wrap(az - sunAz()), need = clearAng(this.txt ? this.l.w : 40) * 1.25; if (Math.abs(df) < need) { const q = az + (df < 0 ? -1 : 1) * Math.min(.5 * dt, need - Math.abs(df)), r = Math.hypot(dx, dz); p.x = cam.position.x - Math.sin(q) * r; p.z = cam.position.z - Math.cos(q) * r } }
    p.y += this.v * dt * (1 + .35 * Math.sin(t * .5 + f)); p.x += (.13 + .16 * Math.sin(t * .23 + f)) * dt; p.z += (-.1 + .16 * Math.sin(t * .19 + f * 2)) * dt; this.g.position.copy(p);
    this.b.rotation.set(Math.sin(t * .9 + f) * .07, t * .12 + f, Math.sin(t * .7 + f * 2) * .08); const a = Math.min(1, this.t / 1.6, (this.life - this.t) / 5); this.m.uniforms.uA.value = a; this.b.scale.setScalar(this.k * 1.5); this.h.scale.setScalar(this.k * (6.2 + .4 * Math.sin(t * 7 + f))); this.h.position.y = .7; this.h.material.opacity = a * (.35 + .5 * U.uNight.value + .15);
    const d = Math.max(9, tmp.copy(p).sub(cam.position).length()), px = clamp(cv.clientWidth * .021, 14.5, 19) / 44, u = 2 * d * Math.tan(cam.fov * Math.PI / 360) / cv.clientHeight * px; this.s.scale.set(this.l.w * u, this.l.h * u, 1); this.s.position.y = -.35 - this.l.h * u * .5; 
    const gone = this.gone(); this.dim = (this.dim ?? 1) + ((gone ? 0 : 1) - (this.dim ?? 1)) * Math.min(1, dt * 9); if (gone && this.t < .1) this.dim = 0; this.s.material.opacity = a * this.dim * this.txt; this.s.visible = this.txt > 0; this.m.uniforms.uA.value = a * this.dim; this.h.material.opacity *= this.dim;
  }
}
for (let i = 0; i < (low ? 12 : 20); i++) lamps.push(new Lamp());
let pend = null; // 자리를 기다리는 소망
function launch(dt) {
  if ((lampWait -= dt) > 0 || reading() >= (queue.length ? (cv.clientWidth < 600 ? 2 : 3) : 1)) return; const l = lamps.find(l => !l.on); if (!l) { if (queue.length) { const o = lamps.reduce((a, b) => b.life - b.t < a.life - a.t ? b : a); o.t = Math.max(o.t, o.life - 3) } return } 
  if (!pend) { const w = next(); if (!w) { lampWait = 1; return } pend = { w, l: label(w.text) } }
  // 보고 있는 쪽 하늘에서, 해와 다른 글씨를 가리지 않는 자리를 고른다. 글씨의 실제 크기로 잰다
  const yaw = place === 'cafe' ? FACE + clamp(wrap(pl.yaw), -.5, .5) : pl.yaw, n = cv.clientWidth < 600, F = focal(), px = lampPx(), hw = pend.l.w * px / 2, lh = pend.l.h * px, wid = Math.max(.05, Math.min(.6, (cv.clientWidth / 2 - hw - 8) / F));
  for (let i = 0; i < 40; i++) {
    const a = yaw + (Math.random() * 2 - 1) * wid, d = 26 + Math.random() * 16, up = Math.random() * 5.5, x = cam.position.x - Math.sin(a) * d, z = cam.position.z - Math.cos(a) * d, p = new V3(x, Math.max(0, land.ht(x, z)) + (n ? 3 : 1.6) + up, z);
    if (sunPx.on && U.uSun.value.y < .5 && Math.abs(wrap(a - sunAz())) < clearAng(pend.l.w) * 1.05) continue;
    const e = (p.y - cam.position.y) / d * F;
    if (lamps.some(o => { if (!o.on || !o.txt) return false; const ox = o.p.x - cam.position.x, oz = o.p.z - cam.position.z, od = Math.hypot(ox, oz), oe = (o.p.y - cam.position.y) / od * F, dx = Math.abs(wrap(Math.atan2(-ox, -oz) - a)) * F, up = e > oe; return dx < hw + o.l.w * px / 2 + 24 && Math.abs(e - oe) < (up ? lh : o.l.h * px) + 2.2 * F / (up ? od : d) + 34 })) continue;
    l.start(pend, p); pend = null; lampWait = queue.length ? .7 : 5 + Math.random() * 3; return;
  }
  lampWait = .2;
}

// ---------- TV 방송: 바깥 정동진을 여러 카메라로 돌아가며 찍는다 ----------
const rt = new THREE.WebGLRenderTarget(low ? 640 : 1120, low ? 360 : 630, { type: THREE.HalfFloatType, samples: low ? 0 : 4 }), tvCam = new THREE.PerspectiveCamera(38, 16 / 9, .5, 9500);
const tc = document.createElement('canvas'); tc.width = 1280; tc.height = 720; const tx = tc.getContext('2d'), tTex = new THREE.CanvasTexture(tc); tTex.minFilter = THREE.LinearFilter; tTex.generateMipmaps = false; let crawl = [], shot = 0, shotT = 0;
const az = d => THREE.MathUtils.degToRad(d);
const SHOTS = [ // [시작 위치, 끝 위치, 방위 시작·끝, 위아래, 화각]
  [[331, 7, 180], [327, 7, 178], 236, 240, .05, 30], [[430, 30, 236], [392, 24, 212], 236, 240, -.02, 42], [[337, 7, 176], [333, 7, 180], 237, 241, .05, 30], [[470, 44, 150], [520, 38, 200], 244, 236, -.05, 44], [[362, 6.5, 200], [358, 6.8, 203], 242, 237, .05, 40]
];
function broadcast(t, dt, m) {
  shotT += dt; if (shotT > 21) { shotT = 0; shot = (shot + 1 + (Math.random() * (SHOTS.length - 1) | 0)) % SHOTS.length }
  const [a, b, y1, y2, pt, fov] = SHOTS[shot], k = shotT / 21, e = k * k * (3 - 2 * k); tvCam.position.set(...a.map((v, i) => v + (b[i] - v) * e)); tvCam.position.y = Math.max(tvCam.position.y, land.ht(tvCam.position.x, tvCam.position.z) + 1.7);
  tvCam.rotation.set(pt + Math.sin(t * .5) * .0016, -az(y1 + (y2 - y1) * e) + Math.sin(t * .37) * .002, 0, 'YXZ'); if (tvCam.fov !== fov) { tvCam.fov = fov; tvCam.updateProjectionMatrix() }
  // 방송 자막
  tx.clearRect(0, 0, 1280, 720); const F = s => `${s}px "Gowun Dodum","Apple SD Gothic Neo",sans-serif`; tx.textBaseline = 'middle'; tx.fillStyle = '#d9402b'; tx.beginPath(); tx.roundRect(34, 28, 150, 66, 9); tx.fill(); tx.fillStyle = '#fff'; tx.font = '700 ' + F(42); tx.textAlign = 'center'; tx.fillText('LIVE', 109, 63); tx.textAlign = 'left';
  const c = '정동진 ' + clock(m); tx.font = F(42); const w = tx.measureText(c).width; tx.fillStyle = 'rgba(11,16,38,.72)'; tx.beginPath(); tx.roundRect(196, 28, w + 40, 66, 9); tx.fill(); tx.fillStyle = '#fff'; tx.fillText(c, 216, 63);
  tx.fillStyle = 'rgba(11,16,38,.82)'; tx.fillRect(0, 638, 1280, 82); tx.fillStyle = '#d9402b'; tx.fillRect(0, 638, 1280, 4); const S = innerWidth < 600 ? 58 : 48; tx.font = F(S); const l = crawl.at(-1); if (!l || l.x + l.w + 90 < 1280) { const n = next(); if (n) { showing.add(n.id); crawl.push({ id: n.id, s: n.text, w: tx.measureText(n.text).width, x: 1280 }) } }
  tx.fillStyle = '#ffeacb'; for (const q of crawl) { q.x -= dt * (still ? 70 : 150); tx.fillText(q.s, q.x, 681) } crawl = crawl.filter(q => q.x + q.w > 0 || (showing.delete(q.id), false)); tTex.needsUpdate = true;
  const f = cam.position.clone(); follow(tvCam.position); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(world, tvCam); renderer.setRenderTarget(null); cam.position.copy(f);
}
const clock = m => kst(SET + m * 60000);

// ---------- 걷기 ----------
let land, W, rooms = {}, bob = 0, stepAt = 0, walk = 0, base = 0; const pl = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0 }, keys = new Set(), joy = { x: 0, y: 0 };
const START = { beach: [...SPOT, FACE + .03, .03], cafe: [.35, -.75, 0, -.01], home: [0, .5, 0, -.05], bar: [-1.1, 2.1, -.2, .1] };
function go(k) { facing = false; fly = null; edgeT = 0; place = k; store('scene', k); const s = START[k]; Object.assign(pl, { x: s[0], z: s[1], yaw: s[2] - (innerWidth < innerHeight ? .13 : 0), pitch: s[3], vx: 0, vz: 0, y: null }); lamps.forEach(l => l.on && l.end()); crawl.forEach(c => showing.delete(c.id)); crawl = []; lampWait = .6; act.v = act.to = 0; act.t = 7; document.body.classList.toggle('compact', k === 'home' || k === 'bar'); envM = 1e9; tone() }
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [u, v] = P[j]; if ((b > z) !== (v > z) && x < (u - a) * (z - b) / (v - b) + a) c = !c } return c };
// 걸을 수 있는 마을 범위: 정동진역에서 해변, 모래시계를 지나 썬크루즈까지 이은 길에서 REACH 미터 안
const ROUTE = [[-240, -360], [-110, -230], [60, -110], [200, 20], [290, 180], [480, 380], [700, 530], [830, 620]], REACH = 170;
const roam = (x, z) => { let m = 1e9; for (let i = 1; i < ROUTE.length; i++) { const [a, b] = ROUTE[i - 1], [c, d] = ROUTE[i], u = c - a, v = d - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v), 0, 1); m = Math.min(m, Math.hypot(x - a - u * t, z - b - v * t)) } return m };
let edgeT = 0; const edge = $('edge'), say = (s, sec) => { if (edge.textContent !== s) edge.textContent = s; edgeT = sec; $('hint').hidden = true };
// 기차에 부딪히면 포물선을 그리며 해수욕장으로 날아간다
let fly = null;
function hitTrain() {
  if (place !== 'beach' || fly) return;
  for (const c of W.train.cars) {
    if (!c.visible) continue; const dx = pl.x - c.position.x, dz = pl.z - c.position.z, a = -c.rotation.y, u = Math.cos(a), v = Math.sin(a);
    if (Math.abs(dx * u + dz * v) > W.train.L / 2 + .4 || Math.abs(dz * u - dx * v) > 1.95) continue;
    const [x, z, yaw, pitch] = START.beach, d = Math.hypot(x - pl.x, z - pl.z); facing = false; joy.x = joy.y = 0; pl.vx = pl.vz = 0;
    fly = { t: 0, T: still ? .01 : clamp(2.2 + d / 260, 2.4, 4.4), a: [pl.x, land.ht(pl.x, pl.z), pl.z, pl.yaw, pl.pitch], b: [x, land.ht(x, z), z, pl.yaw + wrap(yaw - pl.yaw) + (Math.random() < .5 ? -1 : 1) * 6.28318, pitch], h: 16 + d * .09 }; bang(); say('기차에 부딪혔습니다! 정동진 해수욕장으로 날아갑니다.', fly.T); return;
  }
}
function flying(dt) {
  if (!fly) return; fly.t += dt; const k = Math.min(1, fly.t / fly.T), e = k * k * (3 - 2 * k), L = i => fly.a[i] + (fly.b[i] - fly.a[i]) * k;
  pl.x = L(0); pl.z = L(2); pl.y = null; pl.yaw = fly.a[3] + (fly.b[3] - fly.a[3]) * e; pl.pitch = fly.a[4] + (fly.b[4] - fly.a[4]) * e - .55 * Math.sin(k * 3.14159); fly.y = Math.max(L(1) + 4 * fly.h * k * (1 - k), land.ht(pl.x, pl.z) + (k < .04 || k > .96 ? 0 : 1)); lag.y = .3 * Math.sin(fly.t * 9) * (1 - k); lag.x = .3 * Math.sin(fly.t * 7) * (1 - k); lampWait = Math.max(lampWait, .5);
  if (k === 1) { fly = null; pl.yaw = wrap(pl.yaw); lag.y = -.4; step(true); say('정동진 해수욕장에 도착했습니다. 철길에서는 기차를 조심하세요.', 4) }
}
function free(x, z) {
  if (place === 'beach') { if (W.guests.at.some(p => { const d = Math.hypot(p.x - x, p.z - z); return p.v > .5 && d < .5 && d < Math.hypot(p.x - pl.x, p.z - pl.z) })) return false; if (land.sd(x, z) < -4 || land.ht(x, z) < -.45) return false; if (Math.hypot(x - CAFE.x, z - CAFE.z) < 7) { const c = Math.cos(FACE), s = Math.sin(FACE), dx = x - CAFE.x, dz = z - CAFE.z; if (Math.abs(dx * c - dz * s) < 5.4 && Math.abs(dx * s + dz * c) < 3.9) return false } if (Math.abs(land.ht(x, z) - land.ht(pl.x, pl.z)) > 1.1 * Math.hypot(x - pl.x, z - pl.z) + .05) return false; if (roam(x, z) > REACH) { if (!fly) say('마을은 여기까지입니다. 바다 쪽으로 돌아가 주세요.', 2.5); return false } return !W.near.some(P => inside(P, x, z)) }
  const r = rooms[place]; return Math.abs(x) < r.W / 2 - .35 && Math.abs(z) < r.D / 2 - .35 && !(r.blocks || []).some(([a, b, c, d]) => x > a - .2 && x < b + .2 && z > c - .2 && z < d + .2);
}
function move(t, dt) {
  let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joy.x, iz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) + joy.y;
  if (fly) ix = iz = 0; const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l } const out = place === 'beach', run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(joy.x, joy.y) > .97, sp = out ? (run ? 7.5 : 2.7) : 1.5, c = Math.cos(pl.yaw), s = Math.sin(pl.yaw), k = Math.min(1, dt * 9);
  pl.vx += ((ix * c + iz * s) * sp - pl.vx) * k; pl.vz += ((-ix * s + iz * c) * sp - pl.vz) * k; const nx = pl.x + pl.vx * dt, nz = pl.z + pl.vz * dt; if (free(nx, pl.z)) pl.x = nx; else pl.vx = 0; if (free(pl.x, nz)) pl.z = nz; else pl.vz = 0;
  const v = Math.hypot(pl.vx, pl.vz); walk += (clamp(v / 2.4, 0, 1.3) - walk) * Math.min(1, dt * 6); bob += v * dt * (v > 4 ? 3.3 : 4.4); if (v > .4 && Math.floor(bob / Math.PI / 2) !== stepAt) { stepAt = Math.floor(bob / Math.PI / 2); step(out) }
  let px = pl.x, pz = pl.z, gy = 0; if (out) gy = land.ht(px, pz); else if (place === 'cafe') { gy = W.cafeY; const a = Math.cos(FACE), b = Math.sin(FACE); [px, pz] = [CAFE.x + pl.x * a + pl.z * b, CAFE.z - pl.x * b + pl.z * a] }
  pl.y = pl.y === null ? gy : pl.y + (gy - pl.y) * Math.min(1, dt * 12); const m = still ? 0 : 1, br = m * (Math.sin(t * 1.05) * .006 + Math.sin(t * .37) * .005), eye = place === 'home' ? 1.42 : 1.62;
  cam.position.set(px + Math.cos(bob * .5) * .012 * walk * c, pl.y + eye + br - Math.abs(Math.sin(bob * .5)) * .035 * walk, pz - Math.cos(bob * .5) * .012 * walk * s);
  if (fly) cam.position.y = fly.y + eye;
  cam.rotation.set(pl.pitch + m * (Math.sin(t * .43) * .0022 + Math.sin(t * .91) * .001) + tilt, pl.yaw + (place === 'cafe' ? FACE : 0) + m * Math.sin(t * .31) * .0026, m * Math.sin(t * .27) * .0016 + Math.cos(bob * .5) * .0022 * walk, 'YXZ');
}
let tilt = 0;
// 해 지는 쪽(방에서는 TV)을 가리키는 화살표. 이미 그쪽을 보고 있으면 흐려진다
const way = $('way'), wayArrow = way.querySelector('svg'), wayText = way.querySelector('span'); let wayA = 0;
const wayTo = () => place === 'beach' ? FACE : place === 'cafe' ? 0 : Math.atan2(pl.x, pl.z + rooms[place].D / 2);
let facing = false; // 버튼을 누르면 그쪽이 가운데 올 때까지 부드럽게 돌아본다. 도중에 화면을 끌면 멈춘다
const face = () => { if (ready && !fly) facing = true }; $('face').onclick = face; wayArrow.onclick = face;
function turnToSun(dt) {
  if (!facing) return; const r = wrap(wayTo() - pl.yaw), p = START[place][3] - pl.pitch, k = still ? 1 : 1 - Math.exp(-dt * 5);
  pl.yaw += r * k; pl.pitch += p * k; lag.x = clamp(lag.x - r * k * .5, -.3, .3); if (Math.abs(r) < .002 && Math.abs(p) < .002) facing = false;
}
function pointWay(dt) {
  const room = place === 'home' || place === 'bar', r = wrap(wayTo() - pl.yaw), off = THREE.MathUtils.smoothstep(Math.abs(r), .3, .65);
  wayA += (.22 + .5 * off - wayA) * Math.min(1, dt * 5); way.style.opacity = wayA.toFixed(3); wayArrow.style.transform = `perspective(160px) rotateX(48deg) rotateZ(${(-r * 57.2958).toFixed(1)}deg)`;
  const s = room ? '해넘이 TV' : '해 지는 쪽'; if (wayText.textContent !== s) wayText.textContent = s; wayText.style.opacity = off.toFixed(2);
}
const look = (dx, dy) => { if (fly) return; facing = false; const k = 2.1 / cv.clientHeight; pl.yaw += dx * k; pl.pitch = clamp(pl.pitch + dy * k, -1.2, 1.2); lag.x = clamp(lag.x - dx * k * 1.5, -.6, .6); lag.y = clamp(lag.y + dy * k * 1.5, -.5, .5) };
addEventListener('keydown', e => { if (/INPUT/.test(e.target.tagName) && e.target.type === 'text' || document.querySelector('dialog[open]')) return; if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { if (e.target.type === 'range' && e.code.startsWith('Arrow')) return; keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); hint(false) } });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); $('wish').addEventListener('focus', () => keys.clear());
const drag = new Map(), J = $('joy'), K = $('knob');
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag.set(e.pointerId, [e.clientX, e.clientY]); document.activeElement?.blur(); hint(false) });
cv.addEventListener('pointermove', e => { const p = drag.get(e.pointerId); if (!p) return; look(e.clientX - p[0], e.clientY - p[1]); p[0] = e.clientX; p[1] = e.clientY });
for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, e => drag.delete(e.pointerId));
const stick = e => { const r = J.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l } joy.x = x; joy.y = y; K.style.transform = `translate(${x * 34}px,${y * 34}px)` }, drop = () => { joy.x = joy.y = 0; K.style.transform = '' };
J.addEventListener('pointerdown', e => { J.setPointerCapture(e.pointerId); stick(e); hint(false) }); J.addEventListener('pointermove', e => { if (J.hasPointerCapture(e.pointerId)) stick(e) }); for (const k of ['pointerup', 'pointercancel']) J.addEventListener(k, drop);
const hint = v => { $('hint').hidden = !v };

// ---------- 소리 ----------
let ac, lpf, vol, nbuf;
function tone() { if (!ac) return; const o = place === 'beach', t = ac.currentTime; lpf.frequency.setTargetAtTime(o ? 950 : place === 'cafe' ? 330 : 420, t, .4); vol.gain.setTargetAtTime(o ? 1 : place === 'cafe' ? .5 : .3, t, .4) }
function bang() { // 경적과 쿵 소리
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime, g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .03); g.gain.setValueAtTime(.12, t + .55); g.gain.exponentialRampToValueAtTime(.001, t + 1.1); g.connect(ac.destination);
  for (const f of [311, 370, 466]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const q = ac.createBiquadFilter(); q.frequency.value = 1400; const v = ac.createGain(); v.gain.value = .33; o.connect(q).connect(v).connect(g); o.start(t); o.stop(t + 1.2) }
  const o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + .25); v.gain.setValueAtTime(.5, t); v.gain.exponentialRampToValueAtTime(.001, t + .4); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + .45);
}
function step(out) { if (!ac || ac.state !== 'running') return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = nbuf; f.type = 'bandpass'; f.frequency.value = (out ? 900 : 260) * (.8 + Math.random() * .4); f.Q.value = .8; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(out ? .06 : .09, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + (out ? .2 : .09)); s.connect(f).connect(g).connect(ac.destination); s.start(t, Math.random() * 3, .25) }
function boom(v) { // 멀리서 터지는 폭죽 소리
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime, k = v * (place === 'beach' ? .55 : .2), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nbuf; f.type = 'lowpass'; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(90, t + .9);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(k, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + 1.3); s.connect(f).connect(g).connect(ac.destination); s.start(t, Math.random() * 4, 1.4);
}
$('sound').onclick = async () => {
  if (!ac) { ac = new AudioContext(); const n = ac.sampleRate * 7; nbuf = ac.createBuffer(1, n, ac.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; lpf = ac.createBiquadFilter(); lpf.type = 'lowpass'; vol = ac.createGain(); lpf.connect(vol).connect(ac.destination);
    for (const [r, f, a, b] of [[1, .083, .1, .075], [.8, .127, .07, .055], [1.25, .057, .05, .04]]) { const s = ac.createBufferSource(), g = ac.createGain(), o = ac.createOscillator(), q = ac.createGain(); s.buffer = nbuf; s.loop = true; s.playbackRate.value = r; g.gain.value = a; o.frequency.value = f; q.gain.value = b; o.connect(q).connect(g.gain); s.connect(g).connect(lpf); s.start(0, Math.random() * 5); o.start() } tone(); await ac.resume() } else if (ac.state === 'running') await ac.suspend(); else await ac.resume();
  $('sound').setAttribute('aria-pressed', ac.state === 'running');
};

// ---------- 화면 ----------
const two = n => String(n).padStart(2, '0'), kst = ms => { const k = Math.floor(ms / 60000 + 540) % 1440, h = Math.floor(k / 60); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${two(k % 60)}` };
function words(m) {
  if (mode === 'live') { const s = Math.ceil((SET - now()) / 1000); put('count', s > 0 ? `해 지기까지 ${Math.floor(s / 3600)}시간 ${two(Math.floor(s / 60) % 60)}분 ${two(s % 60)}초` : '2027년 첫 해가 졌습니다'); put('note', `정동진은 지금 ${kst(now())}` + (s <= 0 ? '. 새해 복 많이 받으세요' : innerWidth > 600 ? '. 새해 첫 해는 오후 5시 16분에 집니다' : '')) }
  else { const k = SETMIN + Math.floor(m); put('count', `미리보기 오후 ${Math.floor(k / 60) - 12}시 ${two(k % 60)}분`); put('note', m >= 0 ? '새해 첫 해가 졌습니다' : '해가 서쪽으로 기울고 있습니다') }
}
const setMode = v => { mode = v; $('live').setAttribute('aria-pressed', v === 'live'); $('play').setAttribute('aria-pressed', v === 'play') };
$('live').onclick = () => setMode('live'); $('play').onclick = () => { sim = -50; setMode('play') }; $('scrub').oninput = e => { sim = +e.target.value; setMode('scrub') };
let ratio = Math.min(devicePixelRatio || 1, low ? 1.4 : 1.8), slow = 0;
let footH = 66; // 메뉴를 펴도 풍경이 밀리지 않게, 접힌 높이를 기준으로 삼는다
function size() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); cam.aspect = handCam.aspect = w / h; cam.fov = w < h ? 74 : 60; cam.updateProjectionMatrix(); handCam.fov = w < h ? 60 : 48; handCam.updateProjectionMatrix(); const foot = document.querySelector('footer'); if (!foot.classList.contains('open')) { if (foot.offsetHeight) footH = foot.offsetHeight; stage.style.setProperty('--foot', footH + 'px') } const f = (foot.offsetHeight ? footH : 0) / h; base = f * (w < h ? .16 : .2); tilt = -f * (w < h ? .2 : .1) }
new ResizeObserver(size).observe(stage); new ResizeObserver(size).observe(document.querySelector('footer'));
// 연달아 보내면 서버가 정한 시간만큼 버튼에 남은 초를 보여 주고 기다린다
const ME = (() => { let v; try { v = localStorage.getItem('me') } catch {} if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('me', v) } catch {} } return v })();
function cool(sec) {
  const until = Date.now() + sec * 1000, f = () => { const n = Math.ceil((until - Date.now()) / 1000); $('send').disabled = n > 0; $('send').textContent = n > 0 ? n + '초' : '띄우기'; if (n > 0) setTimeout(f, 200) }; f();
}
$('form').onsubmit = async e => {
  let wait = 0;
  e.preventDefault(); const text = $('wish').value.trim(); if (!text) return put('msg', '소망을 적어 주세요'); $('send').disabled = true;
  try { const r = await fetch(API + '/api/wishes', { method: 'POST', body: JSON.stringify({ text, me: ME }) }), d = await r.json(); wait = d.wait || 0; delete d.wait; if (!r.ok) throw new Error(d.error); if (pend) { queue.unshift(pend.w); pend = null } queue.unshift(...add([d])); lampWait = 0; lamps.forEach(l => { l.read = Math.min(l.read, l.t) }); showList(); $('wish').value = ''; put('msg', '소망을 띄웠습니다'); setTimeout(() => { if ($('msg').textContent === '소망을 띄웠습니다') put('msg', '') }, 4000) }
  catch (x) { put('msg', x instanceof TypeError || x instanceof SyntaxError ? '연결이 끊겨 띄우지 못했습니다. 다시 눌러 주세요.' : x.message) } cool(wait);
};
$('open').onclick = () => { $('panel').showModal(); showList() }; $('close').onclick = () => $('panel').close();
$('bg').onclick = () => { $('choices').replaceChildren(...Object.entries(NAMES).map(([k, n]) => { const b = document.createElement('button'), i = document.createElement('img'); b.setAttribute('aria-pressed', k === place); i.src = `w/${k}.jpg`; i.alt = ''; i.width = 480; i.height = 300; b.append(i, n); b.onclick = () => { if (ready) go(k); $('scenes').close() }; return b })); $('scenes').showModal() }; $('bgclose').onclick = () => $('scenes').close();
const clean = v => { document.body.classList.toggle('clean', v); $(v ? 'back' : 'full').focus() };
$('full').onclick = () => { clean(true); stage.requestFullscreen?.().catch(() => {}) }; $('back').onclick = () => { clean(false); if (document.fullscreenElement) document.exitFullscreen() }; document.onfullscreenchange = () => { if (!document.fullscreenElement && document.body.classList.contains('clean')) clean(false) };

// 해가 지면 새해 인사가 하늘에 뜨고 폭죽이 터진다. 10분 동안은 이어서, 한 시간까지는 드문드문 터진다
const hny = $('hny'), hnyBox = { on: false, x: 0, y: 0, w: 0, h: 0 }; let party = 0;
function greet(m, dt) {
  const up = m >= 0; party = up ? party + dt : 0; const live = mode === 'live', sec = !up || live && m > 60 ? -1 : live ? m * 60 : party; fire.step(sec, still || live && m > 10, boom);
  if (hny.classList.contains('on') !== up) hny.classList.toggle('on', up); hnyBox.on = up; if (!up) return;
  const w = hny.offsetWidth, h = hny.offsetHeight, y = hny.offsetTop, hit = place !== 'home' && place !== 'bar' && sunPx.on && Math.abs(sunPx.x - cv.clientWidth / 2) < w / 2 + 40 && sunPx.y > y - 44 && sunPx.y < y + h + 44, to = hit ? Math.round(sunPx.y + 50 - y) : 0; // 해가 글자 높이까지 오르면 글자가 해 아래로 비킨다
  hny.style.translate = `-50% ${to}px`; Object.assign(hnyBox, { x: cv.clientWidth / 2, y: y + to, w, h });
}
function follow(p) { const s = U.uSun.value, y = Math.max(s.y, .05); sun.target.position.copy(p); sun.position.set(p.x + s.x * 120, p.y + y * 120, p.z + s.z * 120) }
let last = 0, T = 0, tvN = 0, roomEnv;
function frame(ms) {
  const dt = Math.min(.08, (ms - last) / 1000 || .016); last = ms; T += dt;
  if (mode === 'play') { sim += dt * 80 / 60; if (sim >= 30) { sim = 30; setMode('scrub') } }
  const m = mode === 'live' ? (now() - SET) / 60000 : sim; $('scrub').value = clamp(m, -50, 30); words(m); setTime(SET + m * 60000, T); light(m);
  hitTrain(); flying(dt); turnToSun(dt); move(T, dt); edgeT -= dt; if (edge.hidden === edgeT > 0) edge.hidden = edgeT <= 0; pointWay(dt); for (const f of W.tick) f(T, dt); moveSway(T); weather.step(dt); findSun(); greet(m, dt); lamps.forEach(l => l.step(T, dt)); const inn = place === 'home' || place === 'bar';
  if (!inn) launch(dt); W.cafe.L.forEach((l, i) => l.intensity = (place === 'cafe' ? 1.5 : 1.1) + U.uNight.value * 3.2);
  let sc = world; if (inn) { const r = rooms[place]; sc = r.s; r.tv.glow(T); r.clock?.(SETMIN + m); r.neon?.(T); if (!low || tvN++ % 2 === 0) broadcast(T, low ? dt * 2 : dt, m) } else follow(cam.position);
  renderer.clear(); renderer.render(sc, cam); moveHand(T, dt, walk); renderer.clearDepth(); renderer.render(handScene, handCam);
  if (T > 4) { slow += ((dt > .03 ? 1 : -.6) - slow) * .015; if (slow > .55 && ratio > .75) { ratio = Math.max(.75, ratio * .82); slow = -.4; size() } } // 느린 기기에서는 해상도를 낮춘다
  requestAnimationFrame(frame);
}
async function boot() {
  const names = ['cup', 'mug', 'remote', 'beer', 'ship', 'pine', 'man', 'sit', 'couple', 'family', 'elders'], ld = new GLTFLoader(); let done = 0; const tickL = () => put('load', `정동진을 불러오는 중 ${Math.round(++done / (names.length + 1) * 100)}%`);
  document.fonts?.load('44px "Gowun Dodum"', '새해'); document.fonts?.load('700 50px "Gowun Batang"', '해넘이');
  const [ln, ...g] = await Promise.all([loadLand('w/').then(l => (tickL(), l)), ...names.map(n => ld.loadAsync(`w/${n}.glb`).then(r => (tickL(), r.scene)))]); const glb = Object.fromEntries(names.map((n, i) => [n, g[i]])); land = ln; await Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1500))]);
  setTime(now(), 0); W = buildWorld(land, glb, low); world.add(W.root); W.near = W.solids; W.guests.set(online - 1); const c = W.cafe = makeCafe(); W.cafeY = Math.max(...[-5, 0, 5].flatMap(a => [-3.5, 0, 3.5].map(b => land.ht(CAFE.x + a * Math.cos(FACE) + b * Math.sin(FACE), CAFE.z - a * Math.sin(FACE) + b * Math.cos(FACE))))) + 4.3; // 2층 카페
  c.g.position.set(CAFE.x, W.cafeY, CAFE.z); c.g.rotation.y = FACE; world.add(c.g); rooms.cafe = { W: c.W, D: c.D, blocks: [[-4.7, 4.7, -3.4, -2.5], [-2.3, 2.3, 1.8, 3.4], [-3.75, -2.05, -.9, .15], [1.85, 3.55, -.4, .6]] };
  rooms.home = makeHome(rt, tTex); rooms.bar = makeBar(rt, tTex, glb.sit); W.bake(renderer);
  { const s = new THREE.Scene(); s.background = new THREE.Color('#2a211c'); const a = (c, x, y, z, w, h) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: 2 })); p.position.set(x, y, z); p.lookAt(0, 0, 0); s.add(p) }; a(new THREE.Color(4, 2.6, 1.5), 2, 3, 1, 1.6, 1.6); a(new THREE.Color(1.4, 1, .9), 0, 1, -4, 3, 1.6); a(new THREE.Color(.6, .5, .5), -4, 0, 2, 3, 3); roomEnv = pm.fromScene(s, .04); for (const k of ['home', 'bar']) { rooms[k].s.environment = roomEnv.texture; rooms[k].s.environmentIntensity = .35 } }
  for (const [k, c] of Object.entries(HAND)) { const g = new THREE.Group(), o = glb[c.k]; o.scale.setScalar(c.s); g.add(o); o.traverse(q => { if (q.isMesh) { q.material.metalness = Math.min(q.material.metalness, 1); q.material.envMapIntensity = .8; q.frustumCulled = false } }); if (c.steam) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.13, .2), steamMat); p.position.set(...c.steam); p.position.y += .08; g.add(p) } handScene.add(g); hands[k] = { g, c } }
  size(); go(place); ready = true; $('load').hidden = true; if (new URLSearchParams(location.search).has('debug')) window.dbg = { weather, fire, sunPx, hnyBox, free, roam, sunAt, SET, lamps, U, pl, cam, go, set: v => { sim = v; setMode('scrub') }, renderer, W, land, HAND, act, world, hands, shot: i => { shot = i; shotT = 5 } }; requestAnimationFrame(frame); hint(true); setTimeout(() => hint(false), 9000);
}
connect(); boot().catch(e => { console.error(e); put('load', '3D 화면을 불러오지 못했습니다. 새로고침해 주세요.') });
