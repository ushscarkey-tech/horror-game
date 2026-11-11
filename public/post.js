// 렌더러와 후처리(블룸). 그래픽 품질 설정(높음/낮음)도 여기서 다룬다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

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
      const pr = renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: pr > 1.1 ? 2 : 4 });
      this.composer = new EffectComposer(renderer, rt);
      this.composer.addPass(new RenderPass(scene, camera));
      this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.55, 0.5, 0.72);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      // 마무리 색: 그늘은 푸르게, 불빛은 따뜻하게, 화면 가장자리에 아주 약한 색 번짐
      this.grade = new ShaderPass(GRADE);
      this.composer.addPass(this.grade);
      this.composer.setSize(window.innerWidth, window.innerHeight);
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
    if (this.composer) this.composer.render();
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
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      vec2 off = c * r2 * 0.010;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col += mix(vec3(-0.008, 0.0, 0.026), vec3(0.026, 0.01, -0.016), smoothstep(0.08, 0.65, l));
      col = mix(vec3(l), col, 1.05);
      col = (col - 0.5) * 1.04 + 0.5;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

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
    if (m.transparent) return;
    o.receiveShadow = true;
    if (!flat(o.geometry) && !(m.alphaTest > 0)) o.castShadow = true;
  });
  moon.castShadow = true;
  const S = moon.shadow;
  S.mapSize.set(2048, 2048);
  S.bias = -0.0006; S.normalBias = 0.05;
  const cam = S.camera;
  cam.left = -95; cam.right = 95; cam.top = 95; cam.bottom = -95; cam.near = 1; cam.far = 300;
  cam.updateProjectionMatrix();
  // 마을 가운데를 비추도록 달 위치를 맞춘다(방향은 그대로)
  moon.target.position.set(60, 0, 60);
  moon.position.set(60 - 36, 96, 60 - 60);
  moon.target.updateMatrixWorld(); moon.updateMatrixWorld();
  renderer.shadowMap.needsUpdate = true;
}
