// 장승: 통나무를 깎은 얼굴(부릅뜬 눈, 주먹코, 이빨 드러낸 입, 수염)과 관모.
// 天下大將軍(남): 관모, 치켜 올라간 굵은 눈썹, 송곳니, 수염. 地下女將軍(여): 족두리, 아몬드 눈, 연지곤지.
// 요철은 기둥 겉면을 밀고 당기고(faceDisp), 칠은 캔버스 텍스처에 그린다(facePaint).
// PC판(Godot) scripts/jangseung.gd, shaders/jangseung.gdshader 와 같은 얼굴이다. 바꾸면 둘 다 고칠 것.
// 얼굴은 +Z(남쪽, 마을 밖)를 본다. u: 정면에서 둘레 거리(m, 반지름 0.32 기준), d: 꼭대기에서 아래로 거리(m).
import * as THREE from 'three';

const HEAD = 1.25;
const band = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const gs = (du, dv, su, sv) => Math.exp(-(du * du) / (su * su) - (dv * dv) / (sv * sv));
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function faceDisp(u, d, fem) {
  const au = Math.abs(u);
  if (au > 0.4 || d > HEAD + 0.05) return 0;
  let disp = 0;
  if (!fem) for (let k = 0; k < 3; k++) disp -= 0.006 * band(d, 0.13 + k * 0.032 + 0.3 * au * au, 0.006) * ss(0.15, 0.07, au);
  disp += 0.012 * gs(au - 0.1, d - 0.27, 0.09, 0.05);
  const bc = fem ? 0.27 - 5 * (au - 0.03) * (0.18 - au) : 0.25 + (0.18 - au) * 0.45;
  const bw = ss(0.02, 0.045, au) * (1 - ss(0.16, 0.19, au));
  disp += band(d, bc, fem ? 0.012 : 0.022) * bw * (fem ? 0.014 : 0.03);
  const er = fem ? 0.042 : 0.052;
  const dx = au - 0.095, dy = (d - (fem ? 0.37 : 0.365)) * (fem ? 1.45 : 1.12);
  const rr = Math.hypot(dx, dy);
  disp -= 0.028 * ss(er * 1.9, er * 1.05, rr);
  if (rr < er * 1.05) { const e = Math.min(rr, er); disp += Math.sqrt(Math.max(0, er * er - e * e)) * 1.05 + 0.01; }
  disp += 0.004 * band(rr, er * 1.1, 0.005);
  const n0 = 0.33, n1 = fem ? 0.53 : 0.57;
  if (d > n0 - 0.03 && d < n1 + 0.06) {
    const t = Math.min(1, Math.max(0, (d - n0) / (n1 - n0)));
    const w = fem ? 0.018 + 0.032 * t ** 1.6 : 0.024 + 0.052 * t ** 1.6;
    const pj = fem ? 0.012 + 0.04 * t * t : 0.016 + 0.066 * t * t;
    const shape = Math.sqrt(Math.max(0, 1 - (au / w) ** 2));
    const fall = ss(n0 - 0.03, n0 + 0.02, d) * (d < n1 ? 1 : band(d, n1, 0.02));
    disp += pj * shape * fall;
    disp += (fem ? 0.016 : 0.03) * gs(au - w * 0.9, d - n1 + 0.012, 0.024, 0.022) * ss(n0, n1, d);
  }
  disp -= 0.03 * gs(au - (fem ? 0.022 : 0.032), d - n1 - 0.004, 0.012, 0.008);
  disp += 0.022 * gs(au - 0.15, d - 0.5, 0.06, 0.08);
  disp -= 0.012 * band(au, 0.075 + (d - 0.5) * (fem ? 0.4 : 0.65), 0.008) * ss(0.5, 0.57, d) * ss(0.7, 0.62, d);
  const dm = fem ? 0.63 : 0.68, mw = fem ? 0.075 : 0.14, oh0 = fem ? 0.016 : 0.04;
  const dmc = dm - (fem ? 0.012 : 0.03) * (au / mw) ** 2;
  if (au < mw * 1.15) {
    const q = Math.min(au / mw, 1);
    const oh = oh0 * Math.sqrt(Math.max(0, 1 - q * q));
    const md = Math.abs(d - dmc);
    if (md < oh && au < mw) disp -= 0.012;
    disp += band(md, oh + 0.007, 0.009) * (fem ? 0.01 : 0.016) * ss(mw * 1.15, mw * 0.9, au);
  }
  disp += 0.012 * gs(au, d - (dm + 0.1), 0.1, 0.05) * (fem ? 1 : 0.5);
  if (!fem) {
    const fb = dm + 0.045, ft = dm - 0.075;
    if (d > ft && d < fb) {
      const t2 = (fb - d) / (fb - ft);
      const fw = 0.02 * (1 - t2) + 0.003;
      disp += 0.018 * ss(fw, fw - 0.004, Math.abs(au - 0.095 - t2 * 0.01));
    }
    const mc = n1 + 0.035 + au * 0.22 + au * au * 1.2;
    disp += 0.012 * band(d, mc, 0.014) * ss(0.015, 0.035, au) * (1 - ss(0.17, 0.2, au));
    const b0 = dm + 0.065, bwid = 0.16 - (d - b0) * 0.12;
    if (d > b0 - 0.03 && d < 1.12) {
      const strand = 0.5 + 0.5 * Math.sin(u * 230 + Math.sin(d * 30) * 2);
      disp += ss(bwid + 0.01, bwid - 0.01, au) * ss(b0 - 0.02, b0 + 0.02, d) * ss(1.12, 1.02, d) * (0.008 + 0.006 * strand);
    }
  }
  disp += 0.04 * gs(au - 0.31, d - 0.43, 0.025, 0.075) - 0.015 * gs(au - 0.31, d - 0.43, 0.01, 0.04);
  disp -= 0.01 * band(d, HEAD - 0.02, 0.008);
  return disp;
}

const P_WHITE = [189, 181, 158], P_BLACK = [9, 8, 7], P_RED = [107, 18, 12];
// 칠 [r, g, b, a] (0~255, a 0~1)
function facePaint(u, d, fem) {
  const au = Math.abs(u);
  const p = [0, 0, 0, 0];
  if (au > 0.4 || d > 1.3) return p;
  const lay = (c, a) => { a = Math.min(1, Math.max(0, a)); if (a <= 0) return; for (let i = 0; i < 3; i++) p[i] += (c[i] - p[i]) * a; p[3] = Math.max(p[3], a); };
  const aa = 0.002;
  const bc = fem ? 0.27 - 5 * (au - 0.03) * (0.18 - au) : 0.25 + (0.18 - au) * 0.45;
  const bw = ss(0.02, 0.045, au) * (1 - ss(0.16, 0.19, au));
  let brow = (1 - ss(-aa, aa, Math.abs(d - bc) - (fem ? 0.007 : 0.016))) * bw;
  if (!fem) brow *= 0.65 + 0.35 * Math.sin(au * 300 - d * 140);
  lay(P_BLACK, brow);
  const er = fem ? 0.042 : 0.052;
  const dx = au - 0.095, dy = (d - (fem ? 0.37 : 0.365)) * (fem ? 1.45 : 1.12);
  const rr = Math.hypot(dx, dy);
  lay(P_WHITE, 1 - ss(er - aa, er + aa, rr));
  const pr = er * (fem ? 0.36 : 0.3);
  const prr = Math.hypot(dx + (fem ? 0 : 0.008), dy - (fem ? 0 : 0.004));
  lay(P_BLACK, 1 - ss(pr - aa, pr + aa, prr));
  lay(fem ? P_BLACK : P_RED, 1 - ss(0, aa * 1.5, Math.abs(rr - er - 0.003) - (fem ? 0.0025 : 0.0035)));
  const n1 = fem ? 0.53 : 0.57;
  const nos = Math.hypot((au - (fem ? 0.022 : 0.032)) / 0.012, (d - n1 - 0.004) / 0.007);
  lay([4, 4, 3], 1 - ss(0.8, 1, nos));
  const dm = fem ? 0.63 : 0.68, mw = fem ? 0.075 : 0.14, oh0 = fem ? 0.016 : 0.04;
  const dmc = dm - (fem ? 0.012 : 0.03) * (au / mw) ** 2;
  if (au < mw * 1.15) {
    const q = Math.min(au / mw, 1);
    const oh = oh0 * Math.sqrt(Math.max(0, 1 - q * q));
    const md = Math.abs(d - dmc);
    const inside = (1 - ss(oh - aa, oh + aa, md)) * (au <= mw ? 1 : 0);
    lay([4, 3, 3], inside);
    const gap = (au + 0.013) % 0.026;
    const tooth = ss(0, 0.004, gap) * ss(0.026, 0.022, gap);
    const row = ss(0.002, 0.005, md) * (1 - ss(oh - 0.006, oh - 0.002, md));
    const k = 1 - 0.25 * md / Math.max(oh, 0.001);
    lay(P_WHITE.map((c) => c * k), inside * tooth * row);
    const lip = (1 - ss(0, aa * 1.5, Math.abs(md - oh - 0.007) - (fem ? 0.006 : 0.008))) * ss(mw * 1.12, mw * 0.98, au);
    lay(P_RED, lip * (1 - inside));
  }
  if (fem) {
    lay(P_RED, 0.85 * (1 - ss(0.022 - aa, 0.022 + aa, Math.hypot(au - 0.15, d - 0.49))));
    lay(P_RED, 0.85 * (1 - ss(0.012 - aa, 0.012 + aa, Math.hypot(au, d - 0.21))));
  } else {
    const fb = dm + 0.045, ft = dm - 0.075;
    if (d > ft && d < fb) {
      const t2 = (fb - d) / (fb - ft);
      const fw = 0.02 * (1 - t2) + 0.003;
      lay(P_WHITE, 1 - ss(fw - aa, fw + aa, Math.abs(au - 0.095 - t2 * 0.01)));
    }
    const mc = n1 + 0.035 + au * 0.22 + au * au * 1.2;
    const mus = (1 - ss(-aa, aa, Math.abs(d - mc) - 0.011 * (1 - au * 4))) * ss(0.015, 0.035, au) * (1 - ss(0.17, 0.2, au));
    lay(P_BLACK, mus * (0.7 + 0.3 * Math.sin(au * 400 + d * 200)));
    const b0 = dm + 0.065, bwid = 0.16 - (d - b0) * 0.12;
    const edge = ss(bwid + 0.004, bwid - 0.004, au) * ss(b0 - 0.01, b0 + 0.01, d) * ss(1.12, 1.06, d);
    lay(P_BLACK, edge * (0.45 + 0.5 * (0.5 + 0.5 * Math.sin(u * 230 + Math.sin(d * 30) * 2))));
  }
  return p;
}

// 작은 값 노이즈(나뭇결, 칠 벗겨짐)
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) { let v = 0, a = 0.5; for (let i = 0; i < 4; i++) { v += a * vnoise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return v; }

const W = 512, H = 1024;
function makeTexture(text, fem, r, h, s, seed) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const circ = Math.PI * 2 * r;
  // 1) 나무: 낮은 해상도로 계산해 늘인다(세로 결이라 티가 안 난다, 폰에서도 빠르게)
  const ww = 128, wh = 256;
  const wc = document.createElement('canvas'); wc.width = ww; wc.height = wh;
  const wg = wc.getContext('2d');
  const wimg = wg.createImageData(ww, wh);
  const L = [107, 97, 84], D = [38, 33, 28], WE = [128, 125, 117];
  for (let py = 0; py < wh; py++) {
    const y = h * (1 - (py + 0.5) / wh);
    for (let px = 0; px < ww; px++) {
      const arc = ((px + 0.5) / ww - 0.5) * circ;
      const grain = fbm(arc * 18 + seed, y * 1.6);
      const fine = vnoise(arc * 70, y * 9 + seed);
      const rings = 0.5 + 0.5 * Math.sin(arc * 90 + grain * 7);
      const k = Math.min(1, Math.max(0, grain * 1.25 - 0.15 + rings * 0.12 + fine * 0.12));
      const bleach = 0.2 + 0.5 * ss(0.4, 0.7, fbm(arc * 4 + 9, y * 0.6 + seed));
      const cn = vnoise(arc * 9 + seed, y * 0.35);
      const crack = ss(0.03, 0, Math.abs(cn - 0.5)) * ss(0.45, 0.75, vnoise(arc * 4 + 5, y * 0.7));
      const low = ss(0.8, 0, y) * 0.7 * vnoise(arc * 15, y * 5);
      const o = (py * ww + px) * 4;
      for (let i = 0; i < 3; i++) {
        let v = D[i] + (L[i] - D[i]) * k;
        v += (WE[i] * (0.75 + fine * 0.3) - v) * bleach;
        wimg.data[o + i] = (v + ([33, 38, 20][i] - v) * low) * (1 - crack * 0.7);
      }
      wimg.data[o + 3] = 255;
    }
  }
  wg.putImageData(wimg, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(wc, 0, 0, W, H);
  // 2) 얼굴 칠: 얼굴 부분만 제 해상도로, 벗겨진 칠을 겹친다
  const fx0 = Math.floor(W * (0.5 - 0.42 * s / circ)), fx1 = Math.ceil(W * (0.5 + 0.42 * s / circ));
  const fy1 = Math.ceil(H * 1.32 * s / h);
  const fw = fx1 - fx0;
  const pimg = g.createImageData(fw, fy1);
  for (let py = 0; py < fy1; py++) {
    const y = h * (1 - (py + 0.5) / H);
    const d = (h - y) / s;
    for (let px = 0; px < fw; px++) {
      const arc = ((fx0 + px + 0.5) / W - 0.5) * circ;
      const pt = facePaint(arc / s, d, fem);
      if (pt[3] <= 0) continue;
      const flake = ss(0.3, 0.5, fbm(arc * 26, y * 26 + seed) * 0.75 + vnoise(arc * 140, y * 9 + seed) * 0.35);
      const o = (py * fw + px) * 4;
      const k = 0.85 + vnoise(arc * 30, y * 3) * 0.25;
      pimg.data[o] = pt[0] * k; pimg.data[o + 1] = pt[1] * k; pimg.data[o + 2] = pt[2] * k;
      pimg.data[o + 3] = 255 * pt[3] * (0.3 + 0.65 * flake);
    }
  }
  const pc = document.createElement('canvas'); pc.width = fw; pc.height = fy1;
  pc.getContext('2d').putImageData(pimg, 0, 0);
  g.drawImage(pc, fx0, 0);
  // 몸통 글씨(붉은 칠)
  g.fillStyle = 'rgba(110,22,14,0.92)';
  g.font = '700 50px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const top = H * (HEAD * s + 0.16) / h, step = 64;
  [...text].forEach((ch, i) => g.fillText(ch, W / 2, top + 30 + i * step));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const geoCache = new Map();
function postGeometry(r, h, fem) {
  const key = `${r}|${h}|${fem}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const s = r / 0.32;
  const ys = [];
  for (let y = 0; y < h - HEAD * s - 0.3; y += 0.15) ys.push(y);
  for (let y = h - HEAD * s - 0.3; y < h; y += 0.012) ys.push(y);
  ys.push(h);
  const ths = [];
  const front = 1.25;
  for (let i = 0; i < 10; i++) ths.push(-Math.PI + (Math.PI - front) * i / 10);
  for (let i = 0; i < 140; i++) ths.push(-front + 2 * front * i / 140);
  for (let i = 0; i <= 10; i++) ths.push(front + (Math.PI - front) * i / 10);
  const cols = ths.length;
  const pos = [], uv = [], col = [], idx = [];
  const baseR = (y) => {
    const d = h - y;
    let rr = r * 1.06 + r * 0.08 * ss(HEAD * s + 0.1, HEAD * s - 0.1, d);
    rr -= r * 0.04 * ss(HEAD * s + 0.05, HEAD * s + 0.12, d) * ss(HEAD * s + 0.25, HEAD * s + 0.12, d);
    if (d < 0.08) rr *= Math.sqrt(Math.max(0, 1 - ((0.08 - d) / 0.08) ** 2 * 0.75));
    return rr;
  };
  for (const y of ys) {
    const br = baseR(y);
    for (const th of ths) {
      const u = th * br;
      const dp = faceDisp(u / s, (h - y) / s, fem) * s;
      const rad = br + dp;
      pos.push(Math.sin(th) * rad, y, Math.cos(th) * rad);
      uv.push(th / (Math.PI * 2) + 0.5, y / h);
      const cav = ss(0.5, 0.2, Math.min(1, Math.max(0, 0.5 + dp * 12)));
      const k = 1 - cav * 0.55;
      col.push(k, k, k);
    }
  }
  for (let k = 0; k < ys.length - 1; k++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = k * cols + i, b = a + 1, c = a + cols, e = c + 1;
      idx.push(a, b, c, b, e, c);
    }
  }
  const top = pos.length / 3;
  pos.push(0, h + 0.01, 0); uv.push(0.5, 1); col.push(1, 1, 1);
  const last = (ys.length - 1) * cols;
  for (let i = 0; i < cols - 1; i++) idx.push(last + i, last + i + 1, top);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geoCache.set(key, geo);
  return geo;
}

function hatGeometry(r, fem) {
  const p = fem
    ? [[0, 0], [1.02, 0], [1.07, 0.03], [1.03, 0.08], [0.8, 0.11], [0.8, 0.16], [0.9, 0.2], [0.72, 0.27], [0.4, 0.3], [0.15, 0.36], [0, 0.37]]
    : [[0, 0], [1.16, 0], [1.16, 0.045], [0.97, 0.05], [0.93, 0.4], [0.9, 0.44], [0.6, 0.46], [0, 0.465]];
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x * r, y)), 40);
}

// 장승 하나(그룹). text: 天下大將軍 / 地下女將軍
export function makeJangseung(text, { radius = 0.3, height = 2.9 } = {}) {
  const fem = text.includes('女');
  const grp = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ map: makeTexture(text, fem, radius * 1.06, height, radius / 0.32, fem ? 37.1 : 11.3), vertexColors: true });
  const post = new THREE.Mesh(postGeometry(radius, height, fem), mat);
  post.castShadow = true;
  const hat = new THREE.Mesh(hatGeometry(radius, fem), new THREE.MeshLambertMaterial({ color: 0x1b1815, side: THREE.DoubleSide }));
  hat.position.y = height - 0.06;
  hat.castShadow = true;
  grp.add(post, hat);
  return grp;
}
