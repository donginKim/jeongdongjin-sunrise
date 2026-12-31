// 정동진에 지금 눈이나 비가 오면 화면에도 내린다. 해가 가리지 않게 하늘빛과 구름은 바꾸지 않는다
import * as THREE from 'three';
import { U } from './sky.js';

const NAMES = [[0, '맑음'], [1, '대체로 맑음'], [2, '구름 조금'], [3, '흐림'], [48, '안개'], [57, '이슬비'], [67, '비'], [77, '눈'], [82, '소나기'], [86, '소낙눈'], [99, '천둥번개']];
const WIND = ['북풍', '북동풍', '동풍', '남동풍', '남풍', '남서풍', '서풍', '북서풍'];
export const wxText = w => w ? `${NAMES.find(n => w.code <= n[0])?.[1] ?? '흐림'}, ${Math.round(w.temp) || 0}℃, ${WIND[Math.round(w.dir / 45) % 8]} ${Math.round(w.wind)}m/s` : '';
function goal(w) {
  if (!w) return { wind: 3, rain: 0, snow: 0 };
  const c = w.code, isSnow = c >= 71 && c <= 77 || c === 85 || c === 86, wet = c >= 51 && !isSnow, hard = [65, 67, 75, 82, 86, 95, 96, 99].includes(c) ? 1 : [55, 57, 63, 73, 81].includes(c) ? .65 : c < 57 ? .22 : .4;
  return { wind: w.wind, rain: wet ? hard : 0, snow: isSnow ? hard : 0 };
}
export function makeWeather(low, cafe) { // cafe: 카페의 위치와 방향. 그 안에는 내리지 않는다
  const root = new THREE.Group(), now = goal(null), un = { uT: U.uT, uC: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uBox: { value: new THREE.Vector4(cafe.x, cafe.z, Math.cos(cafe.a), Math.sin(cafe.a)) }, uH: { value: 800 } }, B = '15.';
  const make = (n, snow) => {
    const s = [], e = []; for (let i = 0; i < n; i++) for (let k = 0; k < (snow ? 1 : 2); k++) { if (k) s.push(...s.slice(-3)); else s.push(Math.random(), Math.random(), Math.random()); e.push(k, i / n) }
    const g = new THREE.BufferGeometry(), u = { ...un, uK: { value: 0 }, uV: { value: new THREE.Vector3() }, uM: { value: new THREE.Vector3() } }; g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3)); g.setAttribute('e', new THREE.Float32BufferAttribute(e, 2));
    const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `attribute vec2 e;uniform float uT,uK,uH;uniform vec4 uBox;uniform vec3 uC,uV,uM;varying float a;
void main(){vec3 q=position*${B}+uM*(.85+.3*fract(position.x*37.+position.z*11.));${snow ? 'q+=vec3(sin(uT*.9+position.y*40.),0.,cos(uT*.7+position.x*50.))*.35;' : ''}
 vec3 p=mod(q-uC,${B})-${B}*.5+uC;float d=distance(p,uC);${snow ? '' : 'p-=uV*e.x*.028;'}
 vec2 w=p.xz-uBox.xy;w=abs(vec2(w.x*uBox.z-w.y*uBox.w,w.x*uBox.w+w.y*uBox.z));
 a=(w.x<5.1&&w.y<3.7?0.:1.)*step(e.y,uK)*smoothstep(.4,1.6,d)*smoothstep(7.5,5.,d)*step(-.2,p.y);
 vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;${snow ? 'gl_PointSize=clamp((.022+.026*fract(position.z*91.))*uH*projectionMatrix[1][1]*.5/-v.z,1.5,16.);' : ''}}`,
      fragmentShader: `uniform vec3 uCol;varying float a;void main(){float k=a*${snow ? 'smoothstep(1.,.25,length(gl_PointCoord-.5)*2.)*.85' : '.42'};if(k<.01)discard;gl_FragColor=vec4(uCol,k);
#include <colorspace_fragment>
}` });
    const o = snow ? new THREE.Points(g, m) : new THREE.LineSegments(g, m), v2 = new THREE.Vector2(); o.frustumCulled = false; o.visible = false; o.renderOrder = 7;
    o.onBeforeRender = (r, sc, cam) => { cam.getWorldPosition(u.uC.value); u.uH.value = r.getRenderTarget()?.height || r.getDrawingBufferSize(v2).y; m.uniformsNeedUpdate = true }; root.add(o); return o;
  };
  const rain = make(low ? 3000 : 5200, false), snow = make(low ? 7000 : 12000, true); let w = null, to = goal(null), first = true;
  return { root, now, rain, snow, get w() { return w }, set(d) { w = d; to = goal(d); if (first && d) { Object.assign(now, to); first = false } },
    step(dt) { // 날씨가 바뀌면 몇 초에 걸쳐 옮겨 간다
      for (const k in now) now[k] += (to[k] - now[k]) * (1 - Math.exp(-dt * .7)); const dir = (w?.dir ?? 300) * Math.PI / 180, vx = -Math.sin(dir) * now.wind, vz = Math.cos(dir) * now.wind; // 바람이 불어오는 쪽의 반대로 날린다
      un.uCol.value.copy(U.uMid.value).lerp(new THREE.Color(1, 1, 1), .35 + .4 * U.uDawn.value);
      for (const [o, k, f, s] of [[rain, now.rain, 9, .55], [snow, now.snow, 1.15, .4]]) { const u = o.material.uniforms; o.visible = k > .02; u.uK.value = k; u.uV.value.set(vx * s, -f, vz * s); u.uM.value.addScaledVector(u.uV.value, dt); u.uM.value.set(u.uM.value.x % 3e4, u.uM.value.y % 3e4, u.uM.value.z % 3e4) }
    } };
}
