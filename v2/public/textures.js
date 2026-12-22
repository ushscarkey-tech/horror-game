// 코드로 그리는 텍스처(이미지 파일 없음). 한 번 만들고 캐시한다.
import * as THREE from 'three';
import { mulberry32 } from '/v2/shared/map.js';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// 반복 가능한 값 노이즈(타일링)
function makeNoise(size, cells, rnd) {
  const g = [];
  for (let i = 0; i < cells * cells; i++) g.push(rnd());
  const at = (x, y) => g[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)];
  return (px, py) => {
    const fx = px / size * cells, fy = py / size * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(size, seed, octaves = [[4, 0.5], [8, 0.25], [16, 0.15], [32, 0.1]]) {
  const rnd = mulberry32(seed);
  const ns = octaves.map(([c]) => makeNoise(size, c, rnd));
  return (x, y) => ns.reduce((s, n, i) => s + n(x, y) * octaves[i][1], 0);
}

function toTex(c, repeat = [1, 1], color = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 픽셀마다 색을 채우는 도우미
function paint(size, seed, fn) {
  const [c, g] = canvas(size, size);
  const img = g.createImageData(size, size);
  const n = fbm(size, seed);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b] = fn(x, y, n(x, y));
    const i = (y * size + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return [c, g];
}
const mix = (a, b, t) => a + (b - a) * t;
const col = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

// ---------------------------------------------------------------- 땅
export function dirt() {
  return cached('dirt', () => {
    const [c, g] = paint(256, 11, (x, y, n) => col([70, 54, 40], [110, 88, 64], n));
    const rnd = mulberry32(5);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${140 + rnd() * 40},${120 + rnd() * 30},${95 + rnd() * 30},${0.25 + rnd() * 0.35})`;
      const r = 0.6 + rnd() * 1.8;
      g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, r, r * 0.7, rnd() * 3, 0, 6.28); g.fill();
    }
    return toTex(c, [24, 24]);
  });
}
export function forestFloor() {
  return cached('forest', () => {
    const [c, g] = paint(256, 12, (x, y, n) => col([30, 28, 20], [62, 56, 38], n));
    const rnd = mulberry32(6);
    g.lineWidth = 0.8;
    for (let i = 0; i < 500; i++) {
      g.strokeStyle = `rgba(${90 + rnd() * 40},${70 + rnd() * 20},${40},${0.3 + rnd() * 0.3})`;
      const x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.28;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); g.stroke();
    }
    return toTex(c, [16, 3]);
  });
}
export function pathTex() {
  return cached('path', () => {
    const [c] = paint(128, 13, (x, y, n) => {
      const rut = Math.abs(((x / 128) * 2) % 1 - 0.5) < 0.08 ? 0.12 : 0;
      return col([92, 76, 58], [128, 108, 84], n * 0.9 - rut);
    });
    return toTex(c, [1, 1]);
  });
}
export function yardTex() {
  return cached('yard', () => {
    const [c] = paint(256, 14, (x, y, n) => col([88, 72, 54], [120, 100, 76], n));
    return toTex(c, [5, 4]);
  });
}

// ---------------------------------------------------------------- 건물
// 회벽(흰 회칠, 오래되어 얼룩진)
export function plaster() {
  return cached('plaster', () => {
    const [c] = paint(256, 21, (x, y, n) => {
      const stain = Math.max(0, (y / 256) - 0.6) * 0.8;
      return col([150, 142, 126], [196, 188, 170], n - stain);
    });
    return toTex(c, [1, 1]);
  });
}
// 흙돌담: 흙 사이에 박힌 돌
export function stoneClay() {
  return cached('stoneClay', () => {
    const [c, g] = paint(256, 22, (x, y, n) => col([104, 88, 66], [140, 122, 94], n));
    const rnd = mulberry32(9);
    for (let row = 0; row < 6; row++) {
      for (let k = 0; k < 7; k++) {
        const x = k * 38 + (row % 2) * 19 + rnd() * 8, y = row * 44 + 20 + rnd() * 8;
        const w = 16 + rnd() * 12, h = 10 + rnd() * 8;
        const v = 70 + rnd() * 50;
        g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
        g.beginPath(); g.ellipse(x, y, w / 2, h / 2, rnd() * 0.5, 0, 6.28); g.fill();
        g.fillStyle = 'rgba(255,255,255,.08)';
        g.beginPath(); g.ellipse(x - 2, y - 2, w / 3, h / 4, 0, 0, 6.28); g.fill();
      }
    }
    return toTex(c, [1, 1]);
  });
}
// 돌담(마른 돌 쌓기)
export function drystone() {
  return cached('drystone', () => {
    const [c, g] = canvas(256, 128);
    g.fillStyle = '#2b2a27'; g.fillRect(0, 0, 256, 128);
    const rnd = mulberry32(31);
    for (let y = 0; y < 128; y += 18) {
      for (let x = -20; x < 256; ) {
        const w = 20 + rnd() * 26;
        const v = 85 + rnd() * 45;
        g.fillStyle = `rgb(${v},${v},${v - 6})`;
        g.beginPath(); g.ellipse(x + w / 2, y + 9, w / 2 - 1.5, 8, 0, 0, 6.28); g.fill();
        x += w;
      }
    }
    return toTex(c, [1, 1]);
  });
}
// 기와: 골과 등이 번갈아 나오는 줄
export function giwa() {
  return cached('giwa', () => {
    const [c, g] = canvas(128, 128);
    const grd = g.createLinearGradient(0, 0, 32, 0);
    grd.addColorStop(0, '#2a2c30'); grd.addColorStop(0.35, '#5a5d62'); grd.addColorStop(0.5, '#6c6f74');
    grd.addColorStop(0.65, '#4f5257'); grd.addColorStop(1, '#25272b');
    for (let x = 0; x < 128; x += 32) { g.save(); g.translate(x, 0); g.fillStyle = grd; g.fillRect(0, 0, 32, 128); g.restore(); }
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 3);
    const rnd = mulberry32(41);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; g.fillRect(rnd() * 128, rnd() * 128, 2, 2); }
    return toTex(c, [1, 1]);
  });
}
// 초가: 짚 결과 새끼줄
export function thatch() {
  return cached('thatch', () => {
    const [c, g] = paint(256, 51, (x, y, n) => col([90, 76, 46], [140, 120, 76], n));
    const rnd = mulberry32(52);
    g.lineWidth = 1;
    for (let i = 0; i < 1600; i++) {
      const x = rnd() * 256, y = rnd() * 256, L = 6 + rnd() * 14;
      const v = rnd();
      g.strokeStyle = v > 0.5 ? `rgba(180,160,110,${0.15 + rnd() * 0.2})` : `rgba(40,32,18,${0.15 + rnd() * 0.25})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 2, y + L); g.stroke();
    }
    g.strokeStyle = 'rgba(30,24,14,.45)'; g.lineWidth = 2;
    for (let k = 0; k < 256; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 10, 256); g.stroke(); }
    return toTex(c, [1, 1]);
  });
}
export function wood() {
  return cached('wood', () => {
    const [c, g] = paint(64, 61, (x, y, n) => {
      const grain = Math.sin(x * 0.9 + n * 8) * 0.5 + 0.5;
      return col([52, 36, 24], [96, 70, 48], grain * 0.6 + n * 0.4);
    });
    return toTex(c, [1, 1]);
  });
}
export function maruTex() {
  return cached('maru', () => {
    const [c, g] = paint(128, 62, (x, y, n) => col([110, 84, 58], [158, 124, 88], n));
    g.fillStyle = 'rgba(30,20,10,.5)';
    for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 1.5, 128);
    return toTex(c, [1, 1]);
  });
}
// 창호지 문(띠살). lit=true면 안에서 불이 켜진 느낌
export function hanji(lit) {
  return cached('hanji' + lit, () => {
    const [c, g] = canvas(64, 128);
    g.fillStyle = lit ? '#e0b77a' : '#8c8576';
    g.fillRect(0, 0, 64, 128);
    if (lit) {
      const grd = g.createRadialGradient(32, 70, 4, 32, 70, 70);
      grd.addColorStop(0, 'rgba(255,220,150,.6)'); grd.addColorStop(1, 'rgba(120,70,20,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 128);
    }
    g.fillStyle = lit ? '#3a2412' : '#2a2219';
    g.fillRect(0, 0, 64, 4); g.fillRect(0, 124, 64, 4); g.fillRect(0, 0, 4, 128); g.fillRect(60, 0, 4, 128);
    for (let x = 12; x < 60; x += 8) g.fillRect(x, 4, 1.6, 120);
    for (const y of [26, 30, 64, 68, 100, 104]) g.fillRect(4, y, 56, 1.6);
    return toTex(c, [1, 1]);
  });
}
export function stoneTex() {
  return cached('stone', () => {
    const [c] = paint(128, 71, (x, y, n) => col([70, 68, 64], [128, 124, 116], n));
    return toTex(c, [1, 1]);
  });
}
export function bark() {
  return cached('bark', () => {
    const [c, g] = paint(64, 81, (x, y, n) => {
      const ridge = Math.abs(Math.sin(x * 0.45 + n * 5));
      return col([30, 22, 16], [78, 58, 42], ridge * 0.6 + n * 0.4);
    });
    return toTex(c, [2, 1]);
  });
}
export function waterTex() {
  return cached('water', () => {
    const [c, g] = paint(128, 91, (x, y, n) => {
      const r = Math.sin(y * 0.3 + n * 6) * 0.5 + 0.5;
      return col([8, 16, 22], [30, 46, 58], r * 0.5 + n * 0.3);
    });
    return toTex(c, [1, 6]);
  });
}
// 안개: 가장자리로 갈수록 사라지는 부드러운 알파 노이즈
export function mistTex() {
  return cached('mist', () => {
    const size = 128;
    const [c, g] = canvas(size, size);
    const img = g.createImageData(size, size);
    const n = fbm(size, 101, [[3, 0.6], [6, 0.3], [12, 0.1]]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (x / size - 0.5) * 2, dy = (y / size - 0.5) * 2;
      const fall = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
      const v = n(x, y) * fall * fall;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.max(0, Math.min(255, v * 2.4 * 255));
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
// 풀 한 포기(알파)
export function grassTex() {
  return cached('grass', () => {
    const [c, g] = canvas(128, 128);
    const rnd = mulberry32(111);
    for (let i = 0; i < 46; i++) {
      const x = 10 + rnd() * 108, h = 50 + rnd() * 72, lean = (rnd() - 0.5) * 40;
      const v = 70 + rnd() * 70;
      g.fillStyle = `rgb(${v * 0.75},${v},${v * 0.5})`;
      const w = 2.5 + rnd() * 3;
      g.beginPath();
      g.moveTo(x - w, 128);
      g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.55, x + lean, 128 - h);
      g.quadraticCurveTo(x + lean * 0.3 + w * 0.4, 128 - h * 0.55, x + w, 128);
      g.closePath(); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

// 오색천(당산나무 금줄)
export function clothTex() {
  return cached('cloth', () => {
    const [c, g] = canvas(5, 1);
    ['#b23a2e', '#d9b64a', '#2f5d9a', '#e9e2d0', '#2f7a46'].forEach((s, i) => { g.fillStyle = s; g.fillRect(i, 0, 1, 1); });
    const t = toTex(c, [1, 1]);
    t.magFilter = THREE.NearestFilter;
    return t;
  });
}

// 소복: 낡은 흰 삼베, 세로 주름, 아래로 갈수록 흙때와 그을음, 올이 풀린 자락
export function sobok() {
  return cached('sobok', () => {
    const W = 256, H = 256;
    const [c, g] = canvas(W, H);
    const img = g.createImageData(W, H);
    const n = fbm(W, 131);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fold = Math.sin(x / W * Math.PI * 2 * 9 + n(x, y) * 3) * 0.5 + 0.5;
      const weave = ((x + y * 3) % 4 === 0 ? -0.04 : 0) + ((x * 3 + y) % 5 === 0 ? -0.03 : 0);
      const grime = Math.pow(1 - y / H, 2.2) * (0.5 + n(x * 2 % W, y) * 0.8); // v=0(아래)이 텍스처 위쪽 줄
      let v = 0.78 + fold * 0.18 + weave - grime * 0.55 + (n(x, y) - 0.5) * 0.12;
      v = Math.max(0.08, Math.min(1, v));
      const i = (y * W + x) * 4;
      img.data[i] = 205 * v; img.data[i + 1] = 210 * v; img.data[i + 2] = 214 * v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // 세로로 번진 얼룩(검은 흙물)
    const rnd = mulberry32(132);
    for (let k = 0; k < 14; k++) {
      const x = rnd() * W, w = 2 + rnd() * 6, h = 30 + rnd() * 120;
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(20,18,16,.55)'); grd.addColorStop(1, 'rgba(20,18,16,0)');
      g.fillStyle = grd; g.fillRect(x, 0, w, h);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}
