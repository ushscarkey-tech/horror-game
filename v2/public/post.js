// 렌더러와 후처리(블룸). 그래픽 품질 설정(높음/낮음)도 여기서 다룬다.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import './atmos.js';
import * as M from '/shared/map.js';

const KEY = 'gmg_quality';
export function getQuality() {
  try { const q = localStorage.getItem(KEY); if (q === 'high' || q === 'low') return q; } catch {}
  // 처음에는 화면이 크거나 모바일 GPU로 보이면 낮음
  try { if (matchMedia('(pointer: coarse)').matches) return 'low'; } catch {}
  return (window.devicePixelRatio || 1) > 2.5 ? 'low' : 'high';
}
export function setQuality(q) { try { localStorage.setItem(KEY, q); } catch {} }

export function makeRenderer(container, quality) {
  const high = quality === 'high';
  const renderer = new THREE.WebGLRenderer({ antialias: !high, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // 셰이더 오류 확인은 그림이 멈추는 큰 원인이라 끈다(?debug=1에서만 켠다)
  renderer.debug.checkShaderErrors = /[?&](debug|test)=1/.test(location.search);
  // 가까운 것부터 그려 뒤에 가려질 곳을 칠하지 않는다
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  // 높음: 달빛 그림자를 한 번만 구워 둔다(매 프레임 다시 그리지 않으므로 거의 공짜)
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.insertBefore(renderer.domElement, container.firstChild);
  return renderer;
}

// 그림 해상도 배율: 컴퓨터가 버거우면 3D 그림만 조금 작게 그려 선명하게 늘린다(글자와 지도는 그대로 또렷하다)
const SCALE_KEY = 'gmg_v2_scale';
const savedScale = () => { try { return parseFloat(localStorage.getItem(SCALE_KEY)) || 0; } catch { return 0; } };

export class View {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.quality = quality;
    this.basePR = renderer.getPixelRatio();
    // 처음에는 화소 200만 개(1080p쯤)를 넘지 않게 시작하고, 그 뒤로는 실제 속도를 보고 맞춘다
    const px = window.innerWidth * window.innerHeight * this.basePR ** 2;
    this.minScale = Math.min(1, 0.6 / this.basePR);
    this.scale = Math.max(this.minScale, Math.min(1, savedScale() || Math.sqrt(2.0e6 / px)));
    this.meter = { t: 0, n: 0, good: 0, cap: 1, capUntil: 0, last: 0 };
    if (quality === 'high') {
      const pr = this.basePR * this.scale, w = Math.round(window.innerWidth * pr), h = Math.round(window.innerHeight * pr);
      // 계단 현상 줄이기(MSAA). 고해상도 화면은 이미 촘촘하니 2배, 보통 화면은 4배
      // 깊이 텍스처: 등불 빛이 안개에 번지는 효과가 벽 뒤로 새지 않게 쓴다
      const rt = this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.basePR > 1.1 ? 2 : 4 });
      rt.depthTexture = new THREE.DepthTexture(w, h);
      this.bloom = new Bloom(new THREE.Vector2(w, h), 0.42, 0.32, 0.78);
      this.bloom.setSize(w, h);
      // 마무리 한 번에: 빛 산란, 빛 번짐, 색, 가장자리, 입자
      this.scatter = new Final(camera);
    }
    this.applyScale();
    this._onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      this.applyScale();
    };
    window.addEventListener('resize', this._onResize);
  }
  applyScale() {
    const pr = this.basePR * this.scale;
    if (this.rt) {
      const w = Math.max(2, Math.round(window.innerWidth * pr)), h = Math.max(2, Math.round(window.innerHeight * pr));
      if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.bloom.setSize(w, h); }
      this.scatter.uniforms.uTexel.value.set(1 / w, 1 / h);
      this.scatter.uniforms.uSharp.value = this.scale < 0.98 ? 0.16 + (1 - this.scale) * 0.3 : 0;
    } else if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.001) this.renderer.setPixelRatio(pr);
  }
  /** 매 프레임 간격(초)을 받아 50~60fps를 지키도록 배율을 맞춘다 */
  adapt(dt, now) {
    const m = this.meter;
    if (document.hidden || dt > 0.6 || now < (m.hold || 0)) { m.t = m.n = 0; return; }
    m.t += dt; m.n++;
    if (m.t < 0.8 || m.n < 6) return;
    const avg = m.t / m.n; m.t = m.n = 0;
    // 배율을 두 번 낮춰도 빨라지지 않으면 그림 탓이 아니다(절전 모드의 30fps 제한 등): 원래 선명도로 되돌리고 한동안 그대로 둔다
    if (now < (m.lock || 0)) return;
    if (m.from && avg <= 1 / 50) m.from = null;
    if (m.from && m.from.n >= 2) {
      const f = m.from; m.from = null;
      if (avg > f.avg * 0.93) { m.lock = now + 300000; this.setScale(f.scale, now); return; }
    }
    if (avg > 1 / 50 && this.scale > this.minScale) {
      m.from = m.from || { avg, scale: this.scale, n: 0 }; m.from.n++;
      // 못 견딘 배율은 한동안 다시 올리지 않는다(오르락내리락하지 않게)
      m.cap = this.scale * 0.95; m.capUntil = now + 45000; m.good = 0;
      this.setScale(this.scale * Math.max(0.72, Math.min(0.92, Math.sqrt(1 / 58 / avg))), now);
    } else if (avg > 1 / 32 && this.scale <= this.minScale && this.scatter && !this.lite) {
      if (++m.bad > 3) this.lite = true; // 그래도 느리면 빛 번짐을 뺀다
    } else if (avg < 1 / 56) {
      m.bad = 0;
      const top = now < m.capUntil ? Math.min(1, m.cap) : 1;
      if (++m.good >= 6 && this.scale * 1.06 <= top + 0.001) { m.good = 0; this.setScale(Math.min(top, this.scale * 1.1), now); }
    } else m.good = 0;
  }
  setScale(s, now) {
    this.scale = Math.max(this.minScale, Math.min(1, s));
    this.meter.hold = now + 250; this.meter.bad = 0;
    this.applyScale();
    try { localStorage.setItem(SCALE_KEY, this.scale.toFixed(3)); } catch {}
  }
  render() {
    const r = this.renderer;
    if (!this.rt) { r.render(this.scene, this.camera); return; }
    // 점광원 목록은 가끔만 다시 모은다(등불, 내 등불)
    if (this.frame === undefined || ++this.frame % 90 === 0) { this.frame = this.frame || 0; this.scatter.collect(this.scene); }
    this.scatter.update(this.scene);
    r.setRenderTarget(this.rt); r.render(this.scene, this.camera);
    if (!this.lite) this.bloom.render(r, null, this.rt);
    this.scatter.draw(r, this.rt, this.lite ? null : this.bloom.result);
  }
  /** 셰이더를 미리 만들어 둔다. 처음 보는 물건이 나올 때 멈추지 않게 */
  async warm() {
    const r = this.renderer;
    r.setRenderTarget(this.rt || null);
    const p = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    await Promise.race([p, new Promise(ok => setTimeout(ok, 15000))]);
  }
  dispose() {
    window.removeEventListener('resize', this._onResize);
    if (this.rt) { this.rt.dispose(); this.bloom.dispose(); }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// 빛 번짐: 반의 반 크기에서 흐리고, 결과를 화면에 바로 더하지 않고 마무리 때 함께 섞는다
class Bloom extends UnrealBloomPass {
  setSize(w, h) { super.setSize(Math.max(64, w >> 1), Math.max(64, h >> 1)); }
  get result() { return this.renderTargetsHorizontal[0].texture; }
  render(renderer, _w, rt) {
    const q = this.fsQuad, pass = (mat, target) => { q.material = mat; renderer.setRenderTarget(target); q.render(renderer); };
    const auto = renderer.autoClear; renderer.autoClear = false;
    this.highPassUniforms.tDiffuse.value = rt.texture; this.highPassUniforms.luminosityThreshold.value = this.threshold;
    pass(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms;
      u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; pass(m, this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; pass(m, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i];
    }
    const c = this.compositeMaterial.uniforms;
    c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius; c.bloomTintColors.value = this.bloomTintColors;
    pass(this.compositeMaterial, this.renderTargetsHorizontal[0]);
    renderer.autoClear = auto;
  }
}

// ---------------------------------------------------------------- 빛 산란(볼류메트릭 느낌)
// 카메라에서 각 화면 점까지(깊이로 벽에서 끊김) 광선을 따라 점광원 빛이 얼마나 공기에 흩어지는지
// 1/거리² 적분을 닫힌 꼴(atan)로 계산해 더한다. 광선 행진이 없어 빛 개수만큼의 식 몇 줄이면 끝난다.
const MAX_SCATTER = 12;
const SCATTER = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uLPos: { value: Array.from({ length: MAX_SCATTER }, () => new THREE.Vector3()) },
    uLCol: { value: Array.from({ length: MAX_SCATTER }, () => new THREE.Vector3()) },
    uLRange: { value: new Float32Array(MAX_SCATTER) },
    uCount: { value: 0 },
    uDensity: { value: 1 }, tBloom: { value: null }, uBloom: { value: 1 }, uTime: { value: 0 }, uTexel: { value: new THREE.Vector2() }, uSharp: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    #define MAXL ${MAX_SCATTER}
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
    uniform vec3 uLPos[MAXL]; uniform vec3 uLCol[MAXL]; uniform float uLRange[MAXL];
    uniform int uCount; uniform float uDensity;
    uniform sampler2D tBloom; uniform float uBloom, uTime, uSharp; uniform vec2 uTexel;
    varying vec2 vUv;
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 c = vUv - 0.5, off = c * dot(c, c) * 0.012; // 아주 약한 색 번짐(가장자리)
      vec3 base = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      if (uSharp > 0.0) {
        // 작게 그린 그림을 늘릴 때 윤곽을 되살린다(둘레 밝기 범위를 넘지 않게)
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
        vec3 lo = min(base, min(min(n, s), min(e, w))), hi = max(base, max(max(n, s), max(e, w)));
        base = clamp(base + (base * 4.0 - n - s - e - w) * uSharp, lo, hi);
      }
      base += texture2D(tBloom, vUv).rgb * uBloom;
      float d = texture2D(tDepth, vUv).x;
      vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      v.xyz /= v.w;
      float L = min(length(v.xyz), 60.0);
      vec3 dir = normalize(mat3(uCamWorld) * v.xyz);
      vec3 acc = vec3(0.0);
      for (int i = 0; i < MAXL; i++) {
        if (i >= uCount) break;
        vec3 op = uLPos[i] - uCamPos;
        float t0 = dot(op, dir);
        float h2 = max(dot(op, op) - t0 * t0, 0.35);
        float h = sqrt(h2);
        // 광선 [0, L] 위에서 1/(h² + (t-t0)²)의 적분
        float s = (atan((L - t0) / h) - atan(-t0 / h)) / h;
        // 빛이 닿는 거리 밖은 빠르게 사라진다. 땅 가까운 공기가 더 짙다
        float r = uLRange[i];
        float fall = exp(-h2 / (r * r * 0.05));
        float lowAir = 0.7 + 0.6 * exp(-max(uLPos[i].y, 0.0) * 0.4);
        // 등불 바로 밑에 서면 번짐을 줄인다(눈앞이 뿌옇게 가리지 않게)
        float nearCam = smoothstep(0.8, 4.0, length(op));
        acc += uLCol[i] * s * fall * lowAir * nearCam;
      }
      // 등불 바로 옆에 서도 화면이 하얗게 차지 않게 부드럽게 눌러 준다
      acc *= uDensity;
      acc = 0.2 * (1.0 - exp(-acc / 0.2));
      gl_FragColor = vec4(base + acc, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // 마무리 색: 그늘은 푸르게, 불빛은 따뜻하게, 가장자리 어둡게, 필름 입자
      vec3 col = clamp(gl_FragColor.rgb, 0.0, 1.0);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += mix(vec3(-0.010, 0.004, 0.030), vec3(0.030, 0.012, -0.020), smoothstep(0.06, 0.6, l));
      col = mix(vec3(l), col, mix(0.9, 1.06, smoothstep(0.05, 0.45, l)));
      col = (col - 0.5) * 1.05 + 0.5;
      col = max(col, 0.0) + 0.006 * vec3(0.6, 0.8, 1.0);
      col *= mix(0.72, 1.0, smoothstep(0.95, 0.22, length(c * vec2(1.15, 1.0))));
      col += (h12(gl_FragCoord.xy + fract(uTime * 7.31) * 517.0) - 0.5) * mix(0.035, 0.012, smoothstep(0.0, 0.5, l));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

class Final {
  constructor(camera) {
    this.uniforms = THREE.UniformsUtils.clone(SCATTER.uniforms);
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SCATTER.vertexShader, fragmentShader: SCATTER.fragmentShader, depthTest: false, depthWrite: false }));
    this.camera = camera;
    this.lights = [];
    this.strength = 1;
  }
  collect(scene) {
    const list = [];
    scene.traverse((o) => { if (o.isPointLight) list.push(o); });
    this.lights = list;
  }
  update(scene) {
    const U = this.uniforms, cam = this.camera;
    cam.updateMatrixWorld();
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    U.uCamWorld.value.copy(cam.matrixWorld);
    U.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    // 가까운 빛부터 최대 MAX_SCATTER개
    const cp = U.uCamPos.value;
    const lights = this.lights.filter(l => l.visible && l.intensity > 0.01 && l.parent);
    const tmp = this._tmp || (this._tmp = new THREE.Vector3());
    for (const l of lights) l.userData._d = l.getWorldPosition(tmp).distanceToSquared(cp);
    lights.sort((a, b) => a.userData._d - b.userData._d);
    let n = 0;
    for (const l of lights) {
      if (n >= MAX_SCATTER) break;
      l.getWorldPosition(U.uLPos.value[n]);
      // 손에 든 등불은 눈앞이라 아주 약하게(화면 전체가 뿌옇게 되지 않게)
      const own = l.parent === cam ? 0.06 : 1;
      const k = l.intensity * 0.0024 * own;
      U.uLCol.value[n].set(l.color.r * k, l.color.g * k, l.color.b * k);
      U.uLRange.value[n] = l.distance || 12;
      n++;
    }
    U.uCount.value = n;
    // 안개가 짙을수록(그믐 안개) 빛이 더 번진다
    const fd = scene.fog && scene.fog.density ? scene.fog.density : 0.01;
    U.uDensity.value = this.strength * Math.min(3, 0.75 + fd * 28);
  }
  draw(renderer, rt, bloom) {
    const U = this.uniforms;
    U.tDiffuse.value = rt.texture; U.tDepth.value = rt.depthTexture;
    U.tBloom.value = bloom || rt.texture; U.uBloom.value = bloom ? 1 : 0; U.uTime.value = (performance.now() / 1000) % 1000;
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }
}

// 달빛 그림자: 건물, 담장, 나무, 바위가 땅에 그림자를 드리운다(높음 품질만).
// 그림자 지도는 마을이 다 만들어진 뒤 한 번만 굽고, 매 프레임 다시 그리지 않는다.
export function setupMoonShadows(renderer, scene, moon) {
  const flat = (g) => /Plane|Shape|Circle|Ring/.test(g.type);
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const m = mats[0];
    if (!m || m.isMeshBasicMaterial || m.isShaderMaterial || m.fog === false) return;
    // 땅이 비스듬히 보일 때 흐려지지 않게
    for (const mm of mats) if (mm.map && mm.map.anisotropy < maxAniso) { mm.map.anisotropy = maxAniso; mm.map.needsUpdate = true; }
    // 표면 요철: 색 텍스처를 그대로 높이로 써서 등불 빛이 흙, 돌, 초가에 결을 만든다(텍스처 한 번 더 읽는 정도)
    for (const mm of mats) if (mm.map && mm.isMeshLambertMaterial && !mm.bumpMap && !mm.normalMap && !mm.transparent && !(mm.alphaTest > 0)) { mm.bumpMap = mm.map; mm.bumpScale = 2.2; mm.needsUpdate = true; }
    if (o.userData.castLeaf) { o.castShadow = o.receiveShadow = true; return; }
    if (m.transparent) return;
    o.receiveShadow = true;
    if (!flat(o.geometry) && !(m.alphaTest > 0)) o.castShadow = true;
  });
  moon.castShadow = true;
  const S = moon.shadow;
  // 맵이 크면 그림자 범위를 넓히고 해상도도 올린다(그림자 한 칸 크기를 비슷하게)
  const MS = M.MAP_SIZE, MC = MS / 2, SCm = M.SCALE;
  const res = SCm > 1.2 ? 4096 : 2048;
  S.mapSize.set(res, res);
  S.bias = -0.0006; S.normalBias = 0.05;
  const cam = S.camera;
  const half = 95 * SCm;
  cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = 1; cam.far = 300 * SCm;
  cam.updateProjectionMatrix();
  // 마을 가운데를 비추도록 달 위치를 맞춘다(방향은 그대로)
  moon.target.position.set(MC, 0, MC);
  moon.position.set(MC - 36 * SCm, 96 * SCm, MC - 60 * SCm);
  moon.target.updateMatrixWorld(); moon.updateMatrixWorld();
  renderer.shadowMap.needsUpdate = true;
}
