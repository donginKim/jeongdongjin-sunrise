import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, NOISE } from './sky.js';
import { LANDTEX } from './sea.js';
const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp;
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const canvasTex = (w, h, f) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
export const mat = (color, roughness = .85, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
export const box = (w, h, d, m, x = 0, y = 0, z = 0) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b;
};

export async function loadLand(base) {
  const [bin, map] = await Promise.all([fetch(base + 'land.bin').then(r => r.arrayBuffer()), fetch(base + 'map.json').then(r => r.json())]);
  const { w, h, s, x0, z0 } = map, H = new Int16Array(bin, 0, w * h), D = new Int8Array(bin, w * h * 2, w * h);
  // 처음 서는 자리는 앞 건물 너머로 해가 지평선까지 보이도록 3m쯤 돋운 모래 언덕이다(실제 지형에는 없다)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const d = Math.hypot(x0 + i * s - SPOT[0], z0 + j * s - SPOT[1]); if (d < 24) H[j * w + i] += 50 * 3.4 * (1 - THREE.MathUtils.smoothstep(d, 5, 24)) }
  const at = (A, k) => (x, z) => {
    const u = clamp((x - x0) / s, 0, w - 1.001), v = clamp((z - z0) / s, 0, h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * w + i;
    return ((A[p] * (1 - a) + A[p + 1] * a) * (1 - b) + (A[p + w] * (1 - a) + A[p + w + 1] * a) * b) * k;
  };
  const f = new Uint16Array(w * h * 2);
  for (let i = 0; i < w * h; i++) { f[i * 2] = THREE.DataUtils.toHalfFloat(H[i] / 50); f[i * 2 + 1] = THREE.DataUtils.toHalfFloat(D[i]) }
  const t = new THREE.DataTexture(f, w, h, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  U.uLand.value = t;
  return { map, ht: at(H, .02), sd: at(D, 1) };
}

function terrain(L) {
  const { ht, sd, map } = L;
  const m = new THREE.MeshStandardMaterial({ roughness: .95 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uLand = U.uLand; sh.uniforms.uT = U.uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vNw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vNw=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vNw;uniform float uT;float gWet,gSand;' + NOISE + LANDTEX)
      .replace('#include <color_fragment>', /* glsl */`
 float sd=land(vW.xz).y;float n1=fbm(vW.xz*.045),n2=fbm(vW.xz*.6),n3=vn(vW.xz*7.),n4=h21(floor(vW.xz*60.));
 float D=length(cameraPosition-vW);float nr=exp(-D*.05);
 float up=normalize(vNw).y;
 vec3 sand=mix(vec3(.50,.39,.27),vec3(.62,.50,.36),n2*.6+n3*.25*nr+.1);sand*=1.-.16*step(.93,n4)*nr-.1*step(n4,.05)*nr;
 vec3 dry=mix(vec3(.27,.22,.12),vec3(.38,.32,.18),n2);dry=mix(dry,vec3(.17,.19,.09),smoothstep(.45,.7,n1));
 vec3 wood=mix(vec3(.055,.085,.045),vec3(.12,.12,.065),n2*.8+n3*.15);
 vec3 rock=mix(vec3(.22,.19,.16),vec3(.42,.36,.30),fbm(vec2(vW.x*.15+vW.z*.15,vW.y*.7)));
 gSand=smoothstep(4.6,3.2,vW.y+n1*1.2)*smoothstep(70.,40.,sd+n1*18.);
 vec3 c=mix(dry,wood,smoothstep(9.,22.,vW.y+n1*14.-4.));
 c=mix(c,sand,gSand);c=mix(c,rock,smoothstep(.86,.70,up+n2*.08));
 float line=1.2+2.6*(.5+.5*sin(uT*.52-.9+vn(vW.xz*.02)*9.));
 gWet=smoothstep(line+3.4,line,sd+n2*1.2)*step(vW.y,1.6);
 float weed=smoothstep(.62,.7,fbm(vW.xz*vec2(1.1,1.1)))*smoothstep(3.,0.,abs(sd-7.5-n1*5.))*gSand;
 c=mix(c,vec3(.05,.045,.03),weed*.7);
 c*=mix(1.,.46,gWet);diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.16,gWet);')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
 {float e=.06,k=exp(-length(cameraPosition-vW)*.07)*gSand*(1.-gWet*.9);vec2 q=vW.xz;
 #define SB(p) (vn((p)*2.3)*.55+vn((p)*6.1)*.22+vn(vec2((p).x*1.1+(p).y*3.4,(p).y*.7))*.3)
 float b0=SB(q);vec2 dg=vec2(SB(q+vec2(e,0.))-b0,SB(q+vec2(0.,e))-b0)/e;
 normal=normalize(normal-(viewMatrix*vec4(dg.x,0.,dg.y,0.)).xyz*.20*k);}`);
  };
  const g = new THREE.Group(), C = 200, ny = new V3();
  for (let cz = map.z0; cz < map.z0 + (map.h - 1) * 5; cz += C) for (let cx = map.x0; cx < map.x0 + (map.w - 1) * 5; cx += C) {
    let near = -99;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) near = Math.max(near, sd(cx + i * 50, cz + j * 50));
    if (near < -40) continue;
    const dd = Math.hypot(Math.max(0, Math.abs(cx + 100 - 200) - 100), Math.max(0, Math.abs(cz + 100) - 100)), st = dd < 420 ? 5 : dd < 800 ? 10 : 20, n = C / st;
    const p = [], N = [], ix = [];
    for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) {
      const x = cx + clamp(i, 0, n) * st, z = cz + clamp(j, 0, n) * st, sk = i < 0 || j < 0 || i > n || j > n;
      p.push(x, ht(x, z) - (sk ? 6 : 0), z);
      ny.set(ht(x - 5, z) - ht(x + 5, z), 10, ht(x, z - 5) - ht(x, z + 5)).normalize(); N.push(ny.x, ny.y, ny.z);
    }
    const q = n + 3;
    for (let j = 0; j < q - 1; j++) for (let i = 0; i < q - 1; i++) { const a = j * q + i; ix.push(a, a + q, a + 1, a + 1, a + q, a + q + 1) }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); b.setIndex(ix);
    const e = new THREE.Mesh(b, m); e.receiveShadow = true; g.add(e);
  }
  return g;
}

const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o };
// 압축된 정수 좌표를 실수로 풀어야 회전과 확대를 적용해도 값이 잘리지 않는다
export function flat(o) {
  const g = new THREE.BufferGeometry(); g.setIndex(o.geometry.index);
  for (const [k, a] of Object.entries(o.geometry.attributes)) { const v = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) v[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(v, a.itemSize)) }
  return g.applyMatrix4(o.matrixWorld);
}
export function resample(P, st) {
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / st));
    for (let k = 0; k < n; k++) o.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  o.push(P.at(-1)); return o;
}
// 땅을 따라가는 띠: 도로, 자갈길, 레일에 쓴다
function strip(P, y, half, lift, side = 0, edge = 0) {
  const p = [], uv = [], ix = []; let len = 0;
  P.forEach(([x, z], i) => {
    const [ax, az] = P[Math.max(0, i - 1)], [bx, bz] = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    if (i) len += Math.hypot(x - P[i - 1][0], z - P[i - 1][1]);
    const cols = edge ? [[-half - edge, -edge], [-half, lift], [half, lift], [half + edge, -edge]] : [[-half, lift], [half, lift]];
    for (const [o, up] of cols) { const X = x + nx * (o + side), Z = z + nz * (o + side); p.push(X, y(X, Z, x, z) + up, Z); uv.push(o, len) }
    if (i) { const c = cols.length, b = i * c; for (let k = 0; k < c - 1; k++) ix.push(b - c + k, b - c + k + 1, b + k, b - c + k + 1, b + k + 1, b + k) }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const both = m => { m.side = THREE.DoubleSide; return m };

function obb(P) { // 가장 긴 변에 맞춘 사각형
  let best = 0, a = 0;
  P.forEach(([x, z], i) => { const [u, v] = P[(i + 1) % P.length], l = Math.hypot(u - x, v - z); if (l > best) { best = l; a = Math.atan2(v - z, u - x) } });
  const c = Math.cos(a), s = Math.sin(a), X = P.map(([x, z]) => x * c + z * s), Z = P.map(([x, z]) => -x * s + z * c);
  const x1 = Math.min(...X), x2 = Math.max(...X), z1 = Math.min(...Z), z2 = Math.max(...Z), mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
  return { x: mx * c - mz * s, z: mx * s + mz * c, w: x2 - x1, d: z2 - z1, a };
}

function buildings(L, group) {
  const R = rng(77), walls = { p: [], n: [], uv: [], c: [], ix: [] }, roofs = { p: [], n: [], c: [], ix: [] }, col = new THREE.Color(), solids = [], ships = [];
  const WALL = ['#d8cfc0', '#c9b8a2', '#e2ddd2', '#b7a08c', '#cfd3d2', '#c4a58c', '#dcc9a8'], ROOF = ['#7d3b2c', '#2f5d78', '#35564a', '#6b4a3a', '#8a4634', '#41525c'];
  const tri = (o, a, b, c, k) => { const i = o.p.length / 3; const n = new V3().subVectors(b, a).cross(new V3().subVectors(c, a)).normalize(); if (n.y < 0) { [b, c] = [c, b]; n.negate() } for (const v of [a, b, c]) { o.p.push(v.x, v.y, v.z); o.n.push(n.x, n.y, n.z); o.c.push(k.r, k.g, k.b) } o.ix.push(i, i + 1, i + 2) };
  for (const b of L.map.b) {
    const P = pts(b.p), o = obb(P);
    if (/썬크루즈|비치크루즈/.test(b.n)) { ships.push({ ...o, sun: b.n[0] === '썬' }); solids.push(P); continue }
    const museum = /시간박물관/.test(b.n), base = Math.min(...P.map(([x, z]) => L.ht(x, z))), top = Math.max(...P.map(([x, z]) => L.ht(x, z)));
    let fl = b.t === 'hotel' ? 8 : b.t === 'motel' ? 4 : b.t === 'school' ? 3 : b.t === 'train_station' ? 1 : L.sd((o.x), (o.z)) < 28 ? 1 : b.a > 400 ? 3 : b.a > 170 ? 2 + (R() * 2 | 0) : 1 + (R() < .35);
    const h = museum ? 3.7 : fl * 3.1 + .5, y1 = top + h;
    col.set(museum ? (b.n[0] === '정' ? '#c8c0b0' : ['#234236', '#5a2420', '#23365a'][R() * 3 | 0]) : b.t === 'train_station' ? '#ece6da' : WALL[R() * WALL.length | 0]);
    let area = 0; P.forEach(([x, z], i) => { const [u, v] = P[(i + 1) % P.length]; area += x * v - u * z });
    const Q = area < 0 ? P : [...P].reverse();
    Q.forEach(([x, z], i) => {
      const [u, v] = Q[(i + 1) % Q.length], l = Math.hypot(u - x, v - z), k = walls.p.length / 3, nx = -(v - z) / l * -1, nz = -(u - x) / l, id = R() * 50;
      walls.p.push(x, base - 1, z, u, base - 1, v, u, y1, v, x, y1, z);
      for (let q = 0; q < 4; q++) { walls.n.push(nx, 0, nz); walls.c.push(col.r, col.g, col.b) }
      walls.uv.push(id * 64, base - 1 - top, id * 64 + l, base - 1 - top, id * 64 + l, h, id * 64, h); walls.ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    solids.push(P);
    if (b.a < 190 && !museum && P.length < 9) { // 박공지붕 집
      col.set(ROOF[R() * ROOF.length | 0]);
      const c = Math.cos(o.a), s = Math.sin(o.a), W = o.w / 2 + .5, D = o.d / 2 + .5, r = D * .55, q = (x, y, z) => new V3(o.x + x * c - z * s, y1 - .15 + y, o.z + x * s + z * c);
      const A = q(-W, 0, -D), B = q(W, 0, -D), C = q(W, 0, D), E = q(-W, 0, D), F = q(-W * .82, r, 0), G = q(W * .82, r, 0);
      tri(roofs, A, B, G, col); tri(roofs, A, G, F, col); tri(roofs, C, E, F, col); tri(roofs, C, F, G, col); tri(roofs, A, F, E, col); tri(roofs, B, C, G, col);
    } else {
      col.set(museum ? '#2b2a2c' : b.t === 'train_station' ? '#6f7f86' : R() < .4 ? '#4d6b59' : '#8b8983');
      const v = Q.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, e, f] of THREE.ShapeUtils.triangulateShape(v, [])) tri(roofs, ...[a, e, f].map(i => new V3(Q[i][0], y1, Q[i][1])), col);
    }
  }
  const geo = o => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); if (o.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); g.setIndex(o.ix); return g };
  const wm = both(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })); wm.defines = { USE_UV: '' };
  wm.onBeforeCompile = sh => {
    sh.uniforms.uNight = U.uNight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;float gWin;vec2 gId;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
 {vec2 q=vUv/vec2(2.7,3.1);gId=floor(q);vec2 f=fract(q);vec2 e=vec2(.012);
 float a=smoothstep(.2,.2+e.x,f.x)*smoothstep(.8,.8-e.x,f.x)*smoothstep(.3,.3+e.y,f.y)*smoothstep(.82,.82-e.y,f.y)*step(0.,vUv.y);
 float bar=1.-step(abs(f.x-.5),.018);gWin=a*bar;
 float fr=smoothstep(.16,.17,f.x)*smoothstep(.84,.83,f.x)*smoothstep(.26,.27,f.y)*smoothstep(.86,.85,f.y)*step(0.,vUv.y);
 diffuseColor.rgb*=.86+.2*fbm(vUv*.7)-.12*smoothstep(1.2,0.,vUv.y);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82),fr*.55);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.045,.06),gWin);}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,gWin);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 {float r=h21(gId+.5);totalEmissiveRadiance+=gWin*step(r,.42*uNight+.06)*mix(vec3(1.,.62,.28),vec3(.9,.86,.7),h21(gId+7.))*(.25+1.1*uNight);}`);
  };
  const w = new THREE.Mesh(geo(walls), wm), r = new THREE.Mesh(geo(roofs), both(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 })));
  w.castShadow = w.receiveShadow = r.castShadow = r.receiveShadow = true; group.add(w, r);
  return { solids, ships };
}

function railway(L, group) {
  const y = (X, Z, x, z) => L.ht(x, z), lines = L.map.rail.map(r => ({ k: r.k, P: resample(pts(r.p), 3) }));
  const bal = [], rl = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0), ties = [];
  for (const { P } of lines) {
    bal.push(strip(P, y, 1.5, .22, 0, .7));
    for (const s of [-.75, .75]) rl.push(strip(P, y, .04, .44, s, .02));
    for (const [x, z, i, S] of resample(P, .65).map((p, i, S) => [...p, i, S])) if (Math.hypot(x - 60, z + 160) < 330 && S[i + 1]) {
      const [u, v] = S[i + 1]; q.setFromAxisAngle(up, -Math.atan2(v - z, u - x)); ties.push(M.compose(new V3(x, L.ht(x, z) + .27, z), q, new V3(1, 1, 1)).clone());
    }
  }
  const b = new THREE.Mesh(mergeGeometries(bal), both(mat('#5d5751', 1))), rr = new THREE.Mesh(mergeGeometries(rl), both(mat('#8b8178', .35, { metalness: .8 })));
  b.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;' + NOISE).replace('#include <color_fragment>', 'diffuseColor.rgb*=.55+.9*vn(vW.xz*9.)*vn(vW.xz*23.)+.3*vn(vW.xz*2.);') };
  b.receiveShadow = true;
  const t = new THREE.InstancedMesh(new THREE.BoxGeometry(.24, .2, 2.4), mat('#8d877e', .9), ties.length); ties.forEach((m, i) => t.setMatrixAt(i, m)); t.receiveShadow = true;
  group.add(b, rr, t);
  // 영동선 본선을 이어 기차 길을 만든다
  const rest = lines.filter(l => l.k === '영동선').map(l => [...l.P]); let path = rest.splice(rest.findIndex(P => P.some(([x, z]) => Math.hypot(x - 115, z - 12) < 4)), 1)[0];
  for (let go = true; go;) {
    go = false;
    for (let i = 0; i < rest.length; i++) for (const f of [0, 1]) for (const e of [0, 1]) {
      if (!rest[i]) continue;
      const P = f ? [...rest[i]].reverse() : rest[i], a = e ? path.at(-1) : path[0], b = e ? P[0] : P.at(-1);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 3) { path = e ? [...path, ...P.slice(1)] : [...P.slice(0, -1), ...path]; rest.splice(i, 1); go = true }
    }
  }
  // 전철주와 전차선
  const poles = [], wire = [], post = resample(path, 45).filter(([x, z]) => Math.hypot(x - 60, z + 100) < 800); let prev;
  post.forEach(([x, z], i) => {
    const [u, v] = post[Math.min(i + 1, post.length - 1)], [s, w] = post[Math.max(0, i - 1)], a = Math.atan2(v - w, u - s), h = L.ht(x, z), nx = -Math.sin(a), nz = Math.cos(a), o = -2.9;
    const p = new THREE.CylinderGeometry(.11, .15, 7.6, 7); p.translate(x + nx * o, h + 3.8, z + nz * o); poles.push(p);
    const arm = new THREE.BoxGeometry(.06, .06, 3.1); arm.rotateY(-a); arm.translate(x + nx * o * .5, h + 6.3, z + nz * o * .5); poles.push(arm);
    const c = [x, h + 5.4, z];
    if (prev) for (const [d, sag] of [[0, 0], [1.1, .8]]) for (let k = 0; k < 8; k++) for (const n of [k, k + 1]) { const f = n / 8; wire.push(prev[0] + (c[0] - prev[0]) * f, prev[1] + (c[1] - prev[1]) * f + d - sag * 4 * f * (1 - f), prev[2] + (c[2] - prev[2]) * f) }
    prev = c;
  });
  const pm = new THREE.Mesh(mergeGeometries(poles.map(g => g.toNonIndexed())), mat('#77797a', .6)); pm.castShadow = true; group.add(pm);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#16161a', transparent: true, opacity: .75 })));
  // 승강장과 지붕
  for (const p of L.map.plat) {
    const P = pts(p), h = P.reduce((s, [x, z]) => s + L.ht(x, z), 0) / P.length, sh = new THREE.Shape(P.map(([x, z]) => new THREE.Vector2(x, -z))), g = new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, h - .9, 0); const e = new THREE.Mesh(g, mat('#a19c93', .9)); e.receiveShadow = e.castShadow = true; group.add(e);
    const o = obb(P), c = new THREE.Group(); c.position.set(o.x, h + .8, o.z); c.rotation.y = -o.a;
    const st = mat('#3f5f73', .5, { metalness: .4 });
    for (let x = -24; x <= 24; x += 8) c.add(box(.18, 3, .18, st, x, 1.5, 0));
    const rf = box(54, .14, 4.2, mat('#5e7f92', .5), 0, 3.1, 0); c.add(rf);
    for (let x = -20; x <= 20; x += 10) c.add(box(2.2, .08, .5, mat('#7a5234', .7), x, .45, .9));
    group.add(c);
  }
  return path;
}

const signTex = (text, bg, fg) => canvasTex(512, 128, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = '700 76px "Gowun Dodum",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 4) });

function train() { // 실제 전동차처럼 앞이 뾰족한 6량 열차
  const cars = [], body = both(mat('#f1f3f4', .32)), dark = both(mat('#2a2d33', .8)), lampM = mat('#fff6dc', .3, { emissive: '#ffe9b0', emissiveIntensity: 2.2 }), navy = mat('#1d3f73', .4), glass = mat('#0a1218', .1, { emissive: '#ffd9a0', emissiveIntensity: 0 }), L = 23;
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group(), end = i === 0 || i === 5, n = 18, P = [], ix = [], sec = 14;
    for (let k = 0; k <= n; k++) {
      const x = (k / n - .5) * L, e = end ? clamp((k / n - .74) / .26, 0, 1) : 0, s = Math.sqrt(1 - e * e * .93), w = 1.55 * (.45 + .55 * s), hh = 3.5 * (.28 + .72 * s);
      for (let j = 0; j <= sec; j++) { const a = j / sec * Math.PI, c = Math.cos(a), q = Math.sin(a); P.push(x, .55 + Math.pow(q, .42) * hh, Math.sign(c) * Math.pow(Math.abs(c), .42) * w) }
    }
    for (let k = 0; k < n; k++) for (let j = 0; j < sec; j++) { const a = k * (sec + 1) + j, b = a + sec + 1; ix.push(a, a + 1, b, a + 1, b + 1, b) }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setIndex(ix); b.computeVertexNormals();
    const shell = new THREE.Mesh(b, body); shell.castShadow = true; g.add(shell);
    for (const k of [0, n]) { // 앞뒤 끝을 막는다
      const Q = [], o = k * (sec + 1) * 3; for (let j = 0; j < sec; j++) { const a = o + j * 3; Q.push(P[a], P[a + 1], P[a + 2], P[a + 3], P[a + 4], P[a + 5], P[o], .55, 0) }
      const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); f.computeVertexNormals(); g.add(new THREE.Mesh(f, end && k ? body : dark));
    }
    if (end) for (const z of [-.52, .52]) g.add(box(.12, .16, .34, lampM, L / 2 + .02, 1.02, z)); // 전조등
    if (end) g.add(box(.08, .5, 1.1, glass, L / 2 + .01, 1.42, 0));
    const wl = end ? 16 : 20, off = end ? -2.6 : 0;
    for (const z of [-1.55, 1.55]) { g.add(box(wl, .8, .05, glass, off, 2.6, z), box(end ? 17 : L, .34, .05, navy, end ? -2.8 : 0, 1.35, z)) }
    if (end) { const f = box(1.7, .06, 1.5, glass, 9.35, 2.75, 0); f.rotation.z = -.72; g.add(f) }
    g.add(box(L * .8, .5, 2.2, mat('#25272b', .8), 0, .35, 0));
    if (i === 5) g.rotation.y = Math.PI;
    const w = new THREE.Group(); w.add(g); cars.push(w);
  }
  return { cars, glass, L: L + .6 };
}

// 함께 보고 있는 사람 수만큼 해변에 서는 하얀 모형. 자리는 모든 화면에서 같고, 시작 자리 가까이부터 채운다
// 처음 서는 자리를 기준으로 한 위치. 바다를 볼 때 쓰던 배치를 해 지는 쪽으로 121도 돌린다
function near(x, z) { const a = THREE.MathUtils.degToRad(121), c = Math.cos(a), s = Math.sin(a); return [SPOT[0] + x * c - z * s, SPOT[1] + x * s + z * c] }
function guests(L, root, tick, taken, max) {
  const part = (g, x, y, z, rz = 0, sz = 1) => { g.scale(1, 1, sz); g.rotateZ(rz); g.translate(x, y, z); return g };
  const geo = mergeGeometries([
    ...[-1, 1].flatMap(s => [part(new THREE.CapsuleGeometry(.075, .66, 3, 9), s * .095, .405, 0), part(new THREE.CapsuleGeometry(.048, .5, 3, 8), s * .262, 1.09, 0, s * .1)]),
    part(new THREE.CapsuleGeometry(.175, .36, 4, 12), 0, 1.09, 0, 0, .68), part(new THREE.CylinderGeometry(.05, .055, .12, 9), 0, 1.46, 0), part(new THREE.SphereGeometry(.115, 14, 11), 0, 1.6, 0)]);
  const m = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: .62 }), me = new THREE.InstancedMesh(geo, m, max), R = rng(2027), at = [], o = new THREE.Object3D(), S = SPOT;
  m.onBeforeCompile = sh => { sh.uniforms.uT = U.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
 {float f=instanceMatrix[3].x*2.3+instanceMatrix[3].z*1.7;float b=transformed.y*transformed.y;transformed.x+=b*(sin(uT*.57+f)*.009+sin(uT*.21+f*2.)*.012);transformed.z+=b*sin(uT*.43+f*1.3)*.010;}`) }; m.customProgramCacheKey = () => 'guests';
  const C = near(6, 8), turn = (dx, dz) => { const a = Math.atan2(-dx, -dz) - FACE; return Math.atan2(Math.sin(a), Math.cos(a)) }, land = Math.sign(turn(...near(14.2, 15.6).map((v, i) => v - S[i]))); // 시작 자리에서 해변이 이어지는 쪽
  for (let k = 0; at.length < max && k < 60000; k++) {
    const r = 5 + Math.sqrt(at.length) * 3.6 + k * .0012, a = R() * 6.283, q = Math.sqrt(R()) * r, x = C[0] + Math.cos(a) * q, z = C[1] + Math.sin(a) * q, d = L.sd(x, z), dx = x - S[0], dz = z - S[1], l = Math.hypot(dx, dz);
    const side = turn(dx, dz), off = Math.abs(side);
    if (at.length < 8 && k < 20000 && (side * land < 0 || off < .2 || off > .4 || l < 11 || l > 30)) continue; // 처음 여덟 명은 폭이 좁은 휴대폰 첫 화면에서도 보이는 자리에
    if (d < 6 || d > 110 || l < 3 || off < .2 && l < 60 || Math.hypot(x - CAFE.x, z - CAFE.z) < 9 || at.some(p => Math.hypot(p.x - x, p.z - z) < 1.25)) continue; // 물, 시작 자리, 해를 가리는 길, 카페는 비운다
    if (taken.some(P => { const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]), w = Math.max(...P.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))); return Math.hypot(c[0] - x, c[1] - z) < w + .7 })) continue;
    at.push({ x, z, y: L.ht(x, z) - .02, a: FACE + (R() - .5) * .5, s: .9 + R() * .17, v: 0 });
  }
  me.count = 0; me.castShadow = me.receiveShadow = true; me.frustumCulled = false; root.add(me); let want = 0;
  tick.push((t, dt) => {
    let top = 0, dirty = false;
    at.forEach((p, i) => { const to = i < want ? 1 : 0; if (p.v !== to) { p.v = to ? Math.min(1, p.v + dt * 1.6) : Math.max(0, p.v - dt * 1.6); dirty = true; const e = p.v * p.v * (3 - 2 * p.v); o.position.set(p.x, p.y, p.z); o.rotation.y = p.a; o.scale.set(p.s * (.6 + .4 * e), p.s * Math.max(e, .001), p.s * (.6 + .4 * e)); o.updateMatrix(); me.setMatrixAt(i, o.matrix) } if (p.v > 0) top = i + 1 });
    me.count = top; if (dirty) me.instanceMatrix.needsUpdate = true;
  });
  return { set: n => { want = clamp(n, 0, at.length) }, at, max: at.length };
}

export function buildWorld(L, glb, low) {
  const root = new THREE.Group(), tick = [], R = rng(4242), d0 = new THREE.Object3D();
  const land = terrain(L); root.add(land);
  const y = (X, Z) => L.ht(X, Z), W = { residential: 2.4, service: 1.9, tertiary: 3.6, unclassified: 2.4, footway: 1, path: .7, pedestrian: 2, cycleway: 1.2, track: 1.5 };
  const rg = {}; for (const r of L.map.road) (rg[/foot|path|ped|cycle/.test(r.k) ? 'w' : 'r'] ??= []).push(strip(resample(pts(r.p), 3), y, W[r.k] || 2, .09));
  for (const [k, c] of [['r', '#3b3b3e'], ['w', '#8f8371']]) { const m = both(mat(c, .92)); m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -8; const e = new THREE.Mesh(mergeGeometries(rg[k]), m); e.receiveShadow = true; root.add(e) }
  const { solids, ships } = buildings(L, root), path = railway(L, root);

  // 두 척의 배 모양 호텔. 썬크루즈는 길이 165m로 놓는다
  const sg = glb.ship; sg.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.material = o.material.clone(); o.material.metalness = 0; o.material.roughness = .55;
    o.material.onBeforeCompile = sh => { sh.uniforms.uNight = U.uNight; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;' + NOISE).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.33));float w=smoothstep(.22,.1,l);totalEmissiveRadiance+=vec3(1.,.64,.3)*w*step(.42,h21(floor(vMapUv*170.)))*uNight*1.5+diffuseColor.rgb*vec3(.5,.42,.4)*uNight*.09;}') };
  });
  for (const s of ships) {
    const c = sg.clone(), k = (s.sun ? 165 : Math.min(130, Math.max(s.w, s.d))) / 1.9, g = new THREE.Group(); c.scale.setScalar(k); c.position.y = .22 * k; g.add(c);
    // 모델은 -x가 뱃머리다. 뱃머리가 바다 쪽을 보게 돌린다
    let a = s.a; if (Math.cos(a) < 0) a += Math.PI; g.position.set(s.x, L.ht(s.x, s.z) - 2.5, s.z); g.rotation.y = -a + Math.PI; root.add(g);
  }

  // 밀레니엄 모래시계
  { const g = new THREE.Group(), x = 303, z = 215, st = mat('#29303a', .35, { metalness: .7 }), r = 4.03; g.position.set(x, L.ht(x, z), z); g.rotation.y = 2.6; // 시작 자리에서 둥근 앞면이 보이게
   
    for (const s of [-1.5, 1.5]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .22, 12, 64), st); t.position.set(0, r + .5, s); t.castShadow = true; g.add(t) }
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(r - .15, r - .15, 2.9, 48, 1, true), both(mat('#a9c4cc', .08, { transparent: true, opacity: .28, metalness: .2 }))); gl.rotation.x = Math.PI / 2; gl.position.y = r + .5; g.add(gl);
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.3, 40, 1, false, Math.PI * .5 - 1.05, 2.1), both(mat('#d9a35a', .95))); sand.rotation.x = Math.PI / 2; sand.position.y = r + .5; g.add(sand);
    for (let i = 0; i < 8; i++) { const b = box(.16, .16, 3, st, Math.cos(i * .785) * r, r + .5 + Math.sin(i * .785) * r, 0); g.add(b) }
    g.add(box(14, .5, 4.4, mat('#8c877f', .9), 0, .1, 0)); root.add(g); solids.push([[x - 5, z - 5], [x + 5, z - 5], [x + 5, z + 5], [x - 5, z + 5]]) }

  // 소나무: 가까운 곳은 모델, 먼 산은 모델을 찍은 그림판
  const uW = { uT: U.uT }, pine = glb.pine, trees = [];
  let pg, pm; pine.updateMatrixWorld(true); pine.traverse(o => { if (o.isMesh) { pg = flat(o); pm = o.material } });
  pg.computeBoundingBox(); const pb = pg.boundingBox, ph = pb.max.y - pb.min.y; pg.translate(0, -pb.min.y, 0);
  pm = pm.clone(); pm.metalness = 0; pm.roughness = .9; pm.side = THREE.DoubleSide;
  pm.onBeforeCompile = sh => { sh.uniforms.uT = U.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
 {vec4 o=instanceMatrix[3];float b=smoothstep(.35,1.8,transformed.y);float f=o.x*.13+o.z*.17;
 transformed.x+=b*(sin(uT*.9+f)*.012+sin(uT*2.3+f*2.+transformed.z*4.)*.007+sin(uT*.37+f)*.014);transformed.z+=b*(sin(uT*1.7+f+transformed.x*5.)*.008);}`) };
  const nearT = [[108, -128, 7], [62, -165, 8], [41, -178, 6.5], [130, -90, 7.5], [142, -72, 6], [70, -148, 5.5], [140, -44, 7], [196, 34, 6.5], [212, 44, 7.5], [203, 27, 5.8]]; for (const [x, z] of nearT) solids.push([[x - .35, z - .35], [x + .35, z - .35], [x + .35, z + .35], [x - .35, z + .35]]);
  for (let i = 0; i < 26; i++) nearT.push([262 + R() * 120, 160 + R() * 60, 5 + R() * 4]);
  const open = (x, z) => { const dx = x - SPOT[0], dz = z - SPOT[1]; return Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - FACE), Math.cos(Math.atan2(-dx, -dz) - FACE))) > .3 && Math.hypot(x - CAFE.x, z - CAFE.z) > 16 && Math.hypot(dx, dz) > 8 }; // 해와 카페 앞은 비운다
  for (const [x, z, h] of nearT) if (L.sd(x, z) > 16 && open(x, z)) trees.push([x, z, h]);
  trees.push([-196, -318, 7]);
  const im = new THREE.InstancedMesh(pg, pm, trees.length); im.castShadow = im.receiveShadow = true;
  trees.forEach(([x, z, h], i) => { d0.position.set(x, L.ht(x, z) - .1, z); d0.rotation.set(0, R() * 6.28, 0); d0.scale.setScalar(h / ph); d0.updateMatrix(); im.setMatrixAt(i, d0.matrix) }); root.add(im);
  // 해가 지나가는 길에는 나무를 심지 않아, 지는 순간까지 해가 보이게 한다
  const inSun = (x, z, h) => [SPOT, [CAFE.x, CAFE.z]].some(([a, b]) => { const dx = x - a, dz = z - b, az = (Math.atan2(dx, -dz) / Math.PI * 180 + 360) % 360; return az > 233 && az < 245 && (h + 11 - 9) / Math.hypot(dx, dz) > .003 });
  const far = [], n = low ? 5000 : 11000;
  for (let i = 0; far.length < n && i < n * 14; i++) {
    const x = -1090 + R() * 2380, z = -1140 + R() * 2580, h = L.ht(x, z), s = L.sd(x, z); if (h < 9 || s < 14) continue;
    const c = Math.sin(x * .011 + 2) * Math.cos(z * .013) + Math.sin(x * .031) * .4; if (h < 24 && c < .1) continue;
    if (Math.hypot(x - 820, z - 640) < 150 || (x > 600 && x < 960 && z > 450 && z < 800 && R() < .8)) continue;
    if (inSun(x, z, h)) continue;
    far.push([x, z, h]);
  }
  const quad = mergeGeometries([0, Math.PI / 2].map(a => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, .5, 0); g.rotateY(a); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0); return g }));
  const bm = new THREE.MeshStandardMaterial({ alphaTest: .45, roughness: 1, side: THREE.DoubleSide }), fm = new THREE.InstancedMesh(quad, bm, far.length), tc = new THREE.Color();
  far.forEach(([x, z, h], i) => { const k = 6 + R() * 6; d0.position.set(x, h - .4, z); d0.rotation.set(0, R() * 3, 0); d0.scale.set(k * 1.05, k, k * 1.05); d0.updateMatrix(); fm.setMatrixAt(i, d0.matrix); tc.setHSL(.26 + R() * .06, .2 * R(), .5 + R() * .35); if (R() < .16) tc.set('#a08060'); fm.setColorAt(i, tc) });
  fm.frustumCulled = false; root.add(fm);
  const bake = renderer => {
    const s = new THREE.Scene(), a = 1.05, cam = new THREE.OrthographicCamera(-a * ph / 2, a * ph / 2, ph, 0, -9, 9), rt = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const mm = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: pm.map, side: 2 })); s.add(mm); const o = renderer.getClearAlpha(), cc = renderer.getClearColor(new THREE.Color());
    renderer.setClearColor('#26351c', 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, o); bm.map = rt.texture; bm.needsUpdate = true;
  };

  // 해넘이를 보러 온 사람들: [모델, 키(가장 높은 곳, m), 모델이 보는 방향 보정, 자리와 색]
  const CROWD = [
    ['couple', 1.8, Math.PI, [near(9.4, 13.2), [150, -62, '#cfe0ff']]],
    ['family', 2.3, Math.PI + .6, [near(18.5, 22.5), [262, 70, '#d8ffe0']]],
    ['elders', 1.68, Math.PI + .4, [near(5.6, 17.8), [137, -80, '#ffe6d0']]],
    // 혼자 온 사람은 외투와 모자를 저마다 다른 색으로 칠한다
    ['man', 1.72, Math.PI, [[...near(14.2, 15.6), '#b3262b', .96], [...near(26.5, 32), '#d9a21b', 1.04], [...near(28.2, 33.4), '#7b4fa0', .91], [...near(37, 44), '#e9e4d8', 1.02], [172, -36, '#2f6b45', .94], [118, -104, '#d9668a', .92], [...near(-4, 10), '#4a6fb0', 1.03]]]
  ];
  for (const [k, tall, fix, at] of CROWD) {
    let mg, mm; glb[k].updateMatrixWorld(true); glb[k].traverse(o => { if (o.isMesh) { mg = flat(o); mm = o.material.clone() } });
    mg.computeBoundingBox(); const bb = mg.boundingBox, mh = bb.max.y - bb.min.y; mg.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); mg.rotateY(fix); mg.scale(tall / mh, tall / mh, tall / mh); mm.metalness = 0;
    mm.onBeforeCompile = sh => { sh.uniforms.uT = U.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
 {float f=instanceMatrix[3].x*1.7+instanceMatrix[3].z;float b=transformed.y;b*=b;float w=transformed.x*.9; // 같이 선 사람도 서로 조금 다르게 흔들린다
 transformed.x+=b*(sin(uT*.61+f+w)*.008+sin(uT*.23+f*2.)*.012);transformed.z+=b*sin(uT*.47+f*1.3+w*2.)*.011;
 transformed.y*=1.+.004*sin(uT*1.5+f+w*3.);}`);
      if (k === 'man') { sh.vertexShader = sh.vertexShader.replace('uniform float uT;', 'uniform float uT;varying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=position.y;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <color_fragment>', `
 {vec3 c=diffuseColor.rgb;float l=dot(c,vec3(.3,.6,.1));float coat=smoothstep(.42,.5,vH)*(1.-smoothstep(1.42,1.48,vH))*(1.-smoothstep(.07,.16,l));
 float hat=smoothstep(1.52,1.56,vH)*smoothstep(.12,.3,l);
 diffuseColor.rgb=mix(c,vColor.rgb*clamp(l*30.,.45,1.3),coat);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vColor.brg,vec3(.8),.25)*l*1.5,hat);}`) } };
    mm.customProgramCacheKey = () => 'crowd-' + k;
    const spot = at.filter(([x, z]) => L.sd(x, z) > 5), pe = new THREE.InstancedMesh(mg, mm, spot.length);
    spot.forEach(([x, z, c, big = 1], i) => { d0.position.set(x, L.ht(x, z) - .03, z); d0.rotation.set(0, FACE + (R() - .5) * .4, 0); d0.scale.setScalar(big * (.98 + R() * .04)); d0.updateMatrix(); pe.setMatrixAt(i, d0.matrix); pe.setColorAt(i, tc.set(c || '#ffffff')); solids.push([[x - .5, z - .5], [x + .5, z - .5], [x + .5, z + .5], [x - .5, z + .5]]) });
    pe.castShadow = pe.receiveShadow = true; pe.name = k; root.add(pe);
  }

  // 가로등
  const lp = []; for (const r of L.map.road) if (!/path/.test(r.k)) for (const [x, z] of resample(pts(r.p), 34)) if (L.sd(x, z) > 12 && L.sd(x, z) < 130 && Math.hypot(x - 200, z) < 520 && !lp.some(p => Math.hypot(p[0] - x, p[1] - z) < 26)) lp.push([x + 2.2, z + 1.4]);
  const pole = mergeGeometries([new THREE.CylinderGeometry(.06, .09, 5, 8).translate(0, 2.5, 0), new THREE.BoxGeometry(1, .07, .07).translate(-.5, 4.95, 0)].map(g => g.toNonIndexed())), li = new THREE.InstancedMesh(pole, mat('#3a3d42', .5, { metalness: .5 }), lp.length), lg = [];
  lp.forEach(([x, z], i) => { const h = L.ht(x, z); d0.position.set(x, h, z); d0.rotation.set(0, 0, 0); d0.scale.setScalar(1); d0.updateMatrix(); li.setMatrixAt(i, d0.matrix); lg.push(x - .95, h + 4.86, z) }); li.castShadow = true; root.add(li);
  root.add(lights(lg, '#ffc27a', 1.5));

  // 바다의 어선: 불을 켜고 물결에 흔들린다
  for (const [x, z, s, a] of [[420, -210, 1, .4], [640, -330, 1.1, 2.2], [300, -420, .9, 1.2], [900, -60, 1.2, .2], [760, -620, 1, 2.8]]) {
    const b = boat(); b.position.set(x, 0, z); b.scale.setScalar(s); root.add(b); const p = R() * 9;
    tick.push(t => { b.position.x = x + Math.sin(t * .011 + p) * 26; b.position.z = z + Math.cos(t * .008 + p) * 18; b.position.y = -.1 + Math.sin(t * .62 + p) * .22 + Math.sin(t * .39 + p * 2) * .14; b.rotation.set(Math.sin(t * .71 + p) * .045 + Math.sin(t * 1.13) * .02, a + Math.sin(t * .05 + p) * .3, Math.sin(t * .53 + p) * .035) });
  }
  tick.push(...gulls(root, low ? 9 : 18));

  // 기차: 1~2분에 한 번, 방향과 속도를 바꿔 가며 지나간다
  const T = train(), len = [0]; path.forEach((p, i) => { if (i) len.push(len[i - 1] + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1])) });
  const on = s => { let i = 1, j = len.length - 1; while (i < j) { const k = (i + j) >> 1; len[k] < s ? i = k + 1 : j = k } const f = clamp((s - len[i - 1]) / (len[i] - len[i - 1]), 0, 1), a = path[i - 1], b = path[i], x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; return new V3(x, L.ht(x, z) + .1, z) };
  T.cars.forEach(c => { c.visible = false; root.add(c) });
  const st = { s: -1, dir: 1, v: 17, wait: 9, end: len.at(-1) };
  tick.push((t, dt) => {
    if (st.wait > 0) { st.wait -= dt; if (st.wait <= 0) { st.dir = Math.random() < .5 ? 1 : -1; st.v = 14 + Math.random() * 9; st.s = st.dir > 0 ? 0 : st.end } return }
    st.s += st.dir * st.v * dt; const L0 = T.L * 6;
    if (st.s < -L0 - 5 || st.s > st.end + L0 + 5) { st.wait = 35 + Math.random() * 55; T.cars.forEach(c => c.visible = false); return }
    T.glass.emissiveIntensity = .15 + U.uNight.value * 1.1;
    T.cars.forEach((c, i) => { const m = st.s - st.dir * (i + .5) * T.L, a = m + st.dir * 8, b = m - st.dir * 8; c.visible = Math.min(a, b) > 1 && Math.max(a, b) < st.end - 1; if (!c.visible) return; const A = on(a), B = on(b); c.position.copy(A).add(B).multiplyScalar(.5); c.rotation.set(0, -Math.atan2(A.z - B.z, A.x - B.x), Math.atan2(A.y - B.y, 16)) });
  });
  return { root, tick, solids, bake, station: st, train: T, guests: guests(L, root, tick, solids, low ? 120 : 300) };
}
export const FACE = -THREE.MathUtils.degToRad(240); // 해 쪽(서남서)을 보는 각도
export const SPOT = [337, 184], CAFE = { x: 302, z: 130 }; // 처음 서는 자리와 카페 자리

export function lights(p, color, size) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uNight: U.uNight, uC: { value: new THREE.Color(color) }, uS: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uS;varying float vF;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(uS*900./-v.z,3.,160.);vF=clamp(1.2-(-v.z)*.0009,.25,1.);}',
    fragmentShader: 'uniform float uNight;uniform vec3 uC;varying float vF;void main(){float d=length(gl_PointCoord-.5)*2.;float a=exp(-d*d*9.)+.22*exp(-d*2.6)*smoothstep(1.,.6,d);gl_FragColor=vec4(uC*a*uNight*vF*1.3,1.);}' });
  const o = new THREE.Points(g, m); o.renderOrder = 8; o.frustumCulled = false; return o;
}
function boat() { // 길이 16m, 폭 4m 연안어선
  const g = new THREE.Group(), P = [], ix = [], n = 16, s = 8;
  for (let i = 0; i <= n; i++) { const u = i / n, x = (u - .5) * 16, w = 2 * Math.pow(Math.sin(Math.min(1, (1 - u) * 1.7 + .06) * 1.57), .8) * (u < .08 ? .86 + u : 1), sh = 1.5 + 1.3 * Math.pow(u, 3) + .25 * Math.pow(1 - u, 2); for (let j = 0; j <= s; j++) { const v = j / s * 2 - 1; P.push(x + (u > .8 ? (Math.abs(v)) * .9 * (u - .8) * 5 : 0), -.5 + (sh + .5) * Math.pow(Math.abs(v), 1.7), Math.sign(v) * w * Math.pow(Math.abs(v), .62)) } }
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) { const a = i * (s + 1) + j, b = a + s + 1; ix.push(a, b, a + 1, a + 1, b, b + 1) }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setIndex(ix); b.computeVertexNormals();
  const w = mat('#e6e2d6', .6); g.add(new THREE.Mesh(b, both(mat('#2c6590', .55))), box(13, .1, 3.4, mat('#7b6a55', .9), -.7, 1.1, 0), box(3.4, 2.2, 2.4, w, -3.4, 2.2, 0), box(3.8, .14, 2.8, mat('#2c6590', .6), -3.4, 3.35, 0), box(.05, .7, 2, mat('#0b1116', .1), -1.68, 2.6, 0));
  const ms = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 5, 6), w); ms.position.set(-1, 4.4, 0); g.add(ms);
  const l = []; for (let i = 0; i < 7; i++) l.push(-1.2 + i * 1.1, 4.1, 0); g.add(lights(l, '#fff0cc', 1.1)); return g;
}
function gulls(root, n) {
  const w = [], ix = []; const add = (x, y, z, s) => w.push(x, y, z, s);
  // 몸통(마름모꼴 단면)과 두 마디 날개. 네 번째 값은 날개 끝일수록 크다
  const B = [[.27, 0, 0], [.17, .045, .04], [0, .06, .065], [-.16, .03, .045], [-.33, .02, .05]]; B.forEach(([x, h, z]) => { add(x, h, 0, 0); add(x, 0, z, 0); add(x, -h * .9, 0, 0); add(x, 0, -z, 0) });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4; ix.push(a, b, a + 4, b, b + 4, a + 4) }
  for (const s of [-1, 1]) { const o = w.length / 4; [[.11, .05], [-.08, .05], [.15, .3], [-.05, .3], [.04, .68], [-.02, .66]].forEach(([x, z]) => add(x, .03, z * s, z)); ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4) }
  const g = new THREE.BufferGeometry(), a = new Float32Array(w.length / 4 * 3), f = new Float32Array(w.length / 4); for (let i = 0; i < f.length; i++) { a.set(w.slice(i * 4, i * 4 + 3), i * 3); f[i] = w[i * 4 + 3] }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('wing', new THREE.BufferAttribute(f, 1)); g.setIndex(ix); g.computeVertexNormals();
  const ph = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute('ph', ph);
  const m = new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: .8, side: THREE.DoubleSide }); m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float wing;attribute vec2 ph;varying float vWg;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{float f=sin(ph.x)*ph.y+.16;float o=max(wing-.3,0.);transformed.y+=wing*f*.9+o*(sin(ph.x-1.)*ph.y*.9-.35*(1.-ph.y));transformed.z*=1.-.12*abs(f);vWg=wing;}'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWg;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.45,.5),smoothstep(.06,.2,vWg));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03),smoothstep(.55,.62,vWg));') };
  const im = new THREE.InstancedMesh(g, m, n), o = new THREE.Object3D(), S = []; im.frustumCulled = false; root.add(im);
  for (let i = 0; i < n; i++) S.push({ cx: 90 + Math.random() * 190, cz: -210 + Math.random() * 190, r: 14 + Math.random() * 40, h: 5 + Math.random() * 20, a: Math.random() * 6.28, w: (.10 + Math.random() * .1) * (Math.random() < .3 ? -1 : 1), p: Math.random() * 6, amp: 0, want: 1, next: Math.random() * 4, s: .95 + Math.random() * .4, l: new V3() });
  return [(t, dt) => {
    S.forEach((b, i) => {
      b.next -= dt; if (b.next < 0) { b.want = Math.random() < .55 ? .06 : .55 + Math.random() * .35; b.next = b.want < .1 ? 2 + Math.random() * 5 : 1 + Math.random() * 3.5 } // 활공과 날갯짓을 불규칙하게 오간다
      b.amp += (b.want - b.amp) * Math.min(1, dt * 2.4); b.p += dt * (5.5 + b.amp * 5); b.a += b.w * dt * (1 + .4 * Math.sin(t * .21 + i));
      const r = b.r * (1 + .4 * Math.sin(t * .063 + i * 2.1)), x = b.cx + Math.cos(b.a) * r + Math.sin(t * .031 + i) * 24, z = b.cz + Math.sin(b.a) * r * .7, y = b.h + Math.sin(t * .17 + i * 1.7) * 2.6 + Math.sin(t * .41 + i) * .7;
      const dx = x - b.l.x, dz = z - b.l.z, dy = y - b.l.y; b.l.set(x, y, z); o.position.set(x, y, z); o.rotation.set(0, -Math.atan2(dz, dx), 0, 'YXZ'); o.rotation.x = clamp(b.w * 3.4, -.7, .7) * (b.w > 0 ? 1 : 1); o.rotation.z = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.5, .5); o.scale.setScalar(b.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); ph.setXY(i, b.p, b.amp);
    }); im.instanceMatrix.needsUpdate = true; ph.needsUpdate = true;
  }];
}
