// 접속 화면과 로비 뒤에서 마을 위를 천천히 도는 배경.
import * as THREE from 'three';
import { createWorld } from './world.js';
import * as M from '/v2/shared/map.js';
import { makeRenderer, View, getQuality } from './post.js';
import { makeGhostModel, animateGhost } from './assets.js';

export class Backdrop {
  constructor() {
    M.useMap(M.BASE_SIZE); // 배경은 늘 원래 마을(판이 끝나고 로비로 돌아왔을 때도)
    const el = document.getElementById('backdrop');
    this.quality = getQuality();
    this.renderer = makeRenderer(el, this.quality);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 700);
    this.view = new View(this.renderer, this.scene, this.camera, this.quality);
    this.world = createWorld(this.scene, 20261031, { quality: this.quality });
    this.world.setDawn(0.05);
    this.scene.fog.density = 0.022;
    this.world.setAmbient('cinema', 1.35);
    // 당산나무 아래 서 있는 창귀
    this.ghost = makeGhostModel();
    this.ghost.position.set(52.2, 0, 72.4);
    this.ghost.rotation.y = 2.6;
    // 창귀가 마을 이곳저곳에 천천히 나타났다 사라진다(갑자기 튀어나오지 않음)
    this.spots = [[52.2, 72.4, 2.6], [45, 64, 1.2], [63, 80, 3.5], [57, 66, 2.0], [40, 78, 0.8], [68, 70, 4.0]];
    this.spotI = -1;
    this.scene.add(this.ghost);
    this.t0 = performance.now();
    this.running = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  loop() {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const t = (performance.now() - this.t0) / 1000;
    const a = 1.2 + t * 0.018;
    if (!this.manual) {
      this.camera.position.set(60 + Math.cos(a) * 34, 9 + Math.sin(t * 0.05) * 2, 74 + Math.sin(a) * 34);
      this.camera.lookAt(58, 1.5, 72);
    }
    this.world.update(t, 1 / 60, this.camera);
    // 16초 주기: 4초 나타남, 8초 머무름, 4초 사라짐
    const cyc = t % 16, idx = Math.floor(t / 16) % this.spots.length;
    if (idx !== this.spotI) { this.spotI = idx; const [x, z, ry] = this.spots[idx]; this.ghost.position.set(x, 0, z); this.ghost.rotation.y = ry; }
    const op = cyc < 4 ? cyc / 4 : cyc < 12 ? 1 : (16 - cyc) / 4;
    this.ghost.userData.mats[0].opacity = 0.8 * op;
    this.ghost.userData.faceMat.opacity = Math.min(1, 1.3 * op);
    // 카메라 쪽으로 몸을 아주 천천히 돌린다
    const want = Math.atan2(this.camera.position.x - this.ghost.position.x, this.camera.position.z - this.ghost.position.z) + Math.PI;
    this.ghost.rotation.y += (want - this.ghost.rotation.y) * 0.002;
    animateGhost(this.ghost, t);
    this.view.render();
  }
  dispose() {
    this.running = false;
    this.view.dispose();
  }
}
