// 렌더러와 후처리(블룸). 그래픽 품질 설정(높음/낮음)도 여기서 다룬다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  // 높음: 달빛 그림자를 한 번만 구워 둔다(매 프레임 다시 그리지 않으므로 거의 공짜)
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.insertBefore(renderer.domElement, container.firstChild);
  return renderer;
}

export class View {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.quality = quality;
    if (quality === 'high') {
      const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
      // 계단 현상 줄이기(MSAA). 고해상도 화면은 이미 촘촘하니 2배, 보통 화면은 4배
      // 깊이 텍스처: 등불 빛이 안개에 번지는 효과가 벽 뒤로 새지 않게 쓴다
      const pr = renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: pr > 1.1 ? 2 : 4 });
      rt.depthTexture = new THREE.DepthTexture(size.x * pr, size.y * pr);
      this.composer = new EffectComposer(renderer, rt);
      this.composer.addPass(new RenderPass(scene, camera));
      // 빛 산란: 등불과 손에 든 등불 둘레의 공기가 빛을 머금는다(화면 한 번, 빛마다 식 하나)
      this.scatter = new ScatterPass(camera);
      this.composer.addPass(this.scatter);
      this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.42, 0.32, 0.78);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      // 마무리 색: 그늘은 푸르게, 불빛은 따뜻하게, 가장자리 어둡게, 필름 입자, 아주 약한 색 번짐
      this.grade = new ShaderPass(GRADE);
      this.composer.addPass(this.grade);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.frame = 0;
    }
    this._onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this._onResize);
  }
  render() {
    if (this.composer) {
      if (this.scatter && this.scatter.enabled) {
        // 점광원 목록은 가끔만 다시 모은다(등불, 내 등불)
        if (this.frame % 90 === 0) this.scatter.collect(this.scene);
        this.scatter.update(this.scene);
      }
      if (this.grade) this.grade.uniforms.uTime.value = (performance.now() / 1000) % 1000;
      this.frame++;
      this.composer.render();
    }
    else this.renderer.render(this.scene, this.camera);
  }
  dispose() {
    window.removeEventListener('resize', this._onResize);
    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      vec2 off = c * r2 * 0.012;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // 나눠 물들이기: 어두운 곳은 청록빛 밤, 밝은 곳(불빛)은 호박색
      vec3 shadowTint = vec3(-0.010, 0.004, 0.030), lightTint = vec3(0.030, 0.012, -0.020);
      col += mix(shadowTint, lightTint, smoothstep(0.06, 0.6, l));
      // 채도: 어둠 속 색은 빠지고(밤눈), 불빛 색은 남긴다
      float sat = mix(0.9, 1.06, smoothstep(0.05, 0.45, l));
      col = mix(vec3(l), col, sat);
      // 부드러운 S자 대비(검은색이 뭉개지지 않게 아주 살짝 띄움)
      col = (col - 0.5) * 1.05 + 0.5;
      col = max(col, 0.0) + 0.006 * vec3(0.6, 0.8, 1.0);
      // 가장자리 어둡게(렌즈)
      float vig = smoothstep(0.95, 0.22, length(c * vec2(1.15, 1.0)));
      col *= mix(0.72, 1.0, vig);
      // 필름 입자: 어두운 곳에서 더 보인다. 색 띠(밴딩)도 같이 지운다
      float g = h12(gl_FragCoord.xy + fract(uTime * 7.31) * 517.0) - 0.5;
      col += g * mix(0.035, 0.012, smoothstep(0.0, 0.5, l));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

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
    uDensity: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    #define MAXL ${MAX_SCATTER}
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
    uniform vec3 uLPos[MAXL]; uniform vec3 uLCol[MAXL]; uniform float uLRange[MAXL];
    uniform int uCount; uniform float uDensity;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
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
      gl_FragColor = vec4(base.rgb + acc, base.a);
    }`,
};

class ScatterPass extends ShaderPass {
  constructor(camera) {
    super(SCATTER);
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
  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    this.uniforms.tDepth.value = readBuffer.depthTexture;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

// 달빛 그림자: 건물, 담장, 나무, 바위가 땅에 그림자를 드리운다(높음 품질만).
// 그림자 지도는 마을이 다 만들어진 뒤 한 번만 굽고, 매 프레임 다시 그리지 않는다.
export function setupMoonShadows(renderer, scene, moon) {
  const flat = (g) => /Plane|Shape|Circle|Ring/.test(g.type);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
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
