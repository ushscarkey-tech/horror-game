// 접속 화면과 로비에서 천천히 떨어지는 재와 불티(캔버스 2D)
export class Ash {
  constructor(cv) {
    this.cv = cv; this.g = cv.getContext('2d');
    this.parts = [];
    this.active = true;
    this.resize = () => { cv.width = window.innerWidth; cv.height = window.innerHeight; };
    this.resize();
    window.addEventListener('resize', this.resize);
    for (let i = 0; i < 70; i++) this.parts.push(this.spawn(true));
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  spawn(anywhere) {
    const ember = Math.random() < 0.18;
    return {
      x: Math.random() * this.cv.width, y: anywhere ? Math.random() * this.cv.height : -10,
      r: ember ? 1 + Math.random() * 1.2 : 1 + Math.random() * 2.2,
      vy: 8 + Math.random() * 18, vx: -6 + Math.random() * 12, ph: Math.random() * 6.28, ember,
      a: ember ? 0.5 + Math.random() * 0.4 : 0.15 + Math.random() * 0.3,
    };
  }
  setActive(v) { this.active = v; this.cv.style.display = v ? 'block' : 'none'; }
  loop(now) {
    requestAnimationFrame(this.loop);
    if (!this.active) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const g = this.g, W = this.cv.width, H = this.cv.height;
    g.clearRect(0, 0, W, H);
    for (const p of this.parts) {
      p.ph += dt * 0.8;
      p.x += (p.vx + Math.sin(p.ph) * 10) * dt;
      p.y += p.vy * dt * (p.ember ? -0.6 : 1);
      if (p.y > H + 10 || p.y < -20 || p.x < -20 || p.x > W + 20) Object.assign(p, this.spawn(false), p.ember ? { y: H + 5 } : {});
      g.fillStyle = p.ember ? `rgba(255,${110 + Math.sin(p.ph * 2) * 30 | 0},50,${p.a})` : `rgba(190,180,170,${p.a})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.29); g.fill();
    }
  }
}
