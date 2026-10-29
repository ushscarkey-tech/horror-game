// 렌더러와 후처리(블룸). 그래픽 품질 설정(높음/낮음)도 여기서 다룬다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
  renderer.shadowMap.enabled = false;
  container.insertBefore(renderer.domElement, container.firstChild);
  return renderer;
}

export class View {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.quality = quality;
    if (quality === 'high') {
      const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
      this.composer = new EffectComposer(renderer);
      this.composer.addPass(new RenderPass(scene, camera));
      this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.55, 0.5, 0.72);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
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
