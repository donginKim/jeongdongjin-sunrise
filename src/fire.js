// 해가 지는 순간부터 하늘에서 터지는 폭죽. 시각만으로 정해지므로 모든 사람이 같은 순간에 같은 폭죽을 본다
import * as THREE from 'three';
import { U } from './sky.js';
import { SPOT } from './land.js';

const RISE = 1.25, LIFE = 4, CYCLE = 5.2, S = SPOT, TAIL = 9; // 올라가는 시간, 한 발의 길이, 다음 발까지의 간격(초)
const COLORS = ['#ff3a1c', '#ffc21f', '#ff3f9e', '#27c4ff', '#ffe08a', '#8a5cff', '#2fe07a'].map(c => new THREE.Color(c));
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v) };

export function makeFire(low) {
  const N = low ? 90 : 170, root = new THREE.Group(), pos = new Float32Array(N * TAIL * 3), more = new Float32Array(N * TAIL * 3);
  for (let i = 0; i < N; i++) { // 공 모양으로 고르게 퍼지는 방향
    const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, v = .86 + .2 * hash(i, 3);
    for (let k = 0; k < TAIL; k++) { const j = (i * TAIL + k) * 3; pos.set([Math.cos(a) * r * v, y * v, Math.sin(a) * r * v], j); more.set([k / TAIL, hash(i, 9), i / N], j) }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('more', new THREE.BufferAttribute(more, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false, toneMapped: false,
    uniforms: { uAge: { value: 0 }, uR: { value: 20 }, uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uH: { value: 800 }, uDrop: { value: 1 } },
    vertexShader: `attribute vec3 more;uniform float uAge,uR,uH,uDrop;uniform vec3 uFrom,uTo,uA,uB;varying vec4 c;
void main(){
 float lag=more.x*.5,b=uAge-${RISE.toFixed(2)};vec3 p;float a,size;
 if(b<0.){ // 꼬리를 끌며 올라간다
  float q=clamp((uAge-more.y*.5*more.x-more.x*.12)/${RISE.toFixed(2)},0.,1.);q=1.-(1.-q)*(1.-q);p=mix(uFrom,uTo,q);p.x+=sin(more.z*40.)*.25*more.x;
  a=more.z<.16?(1.-more.x)*.75*smoothstep(0.,.1,uAge):0.;size=1.5;c.rgb=vec3(1.,.8,.5);
 }else{
  float t=max(b-lag*min(1.,b*1.6),0.),out1=1.-exp(-2.5*t);p=uTo+position*uR*out1;p.y-=uDrop*t*t*1.25;
  float end=2.05+more.y*.65;a=(1.-smoothstep(end*.45,end,b))*pow(1.-more.x,1.2);a*=.75+.25*sin(b*24.*(.6+more.y)+more.z*80.)*smoothstep(.7,1.4,b);
  size=2.5*(1.-more.x*.6);c.rgb=mix(mix(uA,uB,step(.62,more.z)),vec3(1.,.97,.88),exp(-b*6.)*.85+step(more.x,.01)*.3);
 }
 vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=a<.01?0.:max(1.6,size*uH*projectionMatrix[1][1]*.5/-mv.z);c.a=a;
}`,
    fragmentShader: `varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=c.a*min(1.,(exp(-d*d*3.2)-.04)*1.25);if(a<.004)discard;gl_FragColor=vec4(c.rgb,1.);
#include <colorspace_fragment>
 gl_FragColor=vec4(gl_FragColor.rgb*a*1.05,a*.9);}`
  });
  const size = new THREE.Vector2(), shells = Array.from({ length: low ? 5 : 8 }, (_, j) => {
    const p = new THREE.Points(geo, mat.clone()); p.frustumCulled = false; p.visible = false; p.renderOrder = 8; p.n = null;
    p.onBeforeRender = r => { p.material.uniforms.uH.value = r.getRenderTarget()?.height || r.getDrawingBufferSize(size).y; p.material.uniformsNeedUpdate = true }; root.add(p); return p;
  });
  // sec: 해가 진 뒤 흐른 초(지기 전이면 음수), few: 드문드문, bang: 터질 때 부르는 함수
  return { root, shells, step(sec, few, bang) {
    shells.forEach((p, j) => {
      const at = sec - j * CYCLE / shells.length, n = Math.floor(at / CYCLE), age = at - n * CYCLE - hash(j, n) * .5, u = p.material.uniforms;
      p.visible = sec >= 0 && n >= 0 && age > 0 && age < LIFE && (!few || j < 2 && hash(n, j + 20) < .5); if (!p.visible) { p.n = null; return }
      if (p.n !== n) { // 새로 쏘아 올린다. 해가 있는 방향은 비우고 양옆에서, 해보다 높이 터뜨린다
        p.n = n; p.done = age > RISE + .2; const h = k => hash(j * 13 + k, n + 1), s = U.uSun.value, sun = Math.atan2(-s.x, -s.z), off = ((n + j) % 2 ? 1 : -1) * (.15 + .22 * h(1)), a = sun + off, d = 175 + 45 * h(2), alt = Math.asin(s.y);
        const x = S[0] - Math.sin(a) * d, z = S[1] - Math.cos(a) * d, y = d * Math.tan(Math.min(.62, Math.max(.2, alt + .13) + .17 * h(3)));
        u.uTo.value.set(x, y, z); u.uFrom.value.set(x + (h(4) - .5) * 8, 1, z + (h(5) - .5) * 8); u.uR.value = 15 + 9 * h(6); u.uDrop.value = .8 + h(7) * .8;
        const c = Math.floor(h(8) * COLORS.length); u.uA.value.copy(COLORS[c]); u.uB.value.copy(COLORS[h(9) < .5 ? c : (c + 1 + Math.floor(h(10) * 5)) % COLORS.length]);
      }
      u.uAge.value = age; if (!p.done && age > RISE + .5) { p.done = true; bang?.(.6 + .4 * hash(j, n + 5)) } // 소리는 170m쯤 떨어져 있어 0.5초 늦다
    });
  } };
}
