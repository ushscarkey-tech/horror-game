// WebSocket 연결, 재접속, 왕복 지연 측정.
// https로 열리면 wss로, http면 ws로 연결한다.

const SESSION_KEY = 'gmg2_session';

export class Net {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.rtt = 0;
    this.open = false;
    this.retry = 0;
    this.closedByUser = false;
    this.queue = [];
  }
  get session() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  }
  set session(v) {
    try { v ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(v)) : sessionStorage.removeItem(SESSION_KEY); } catch {}
  }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }
  emit(type, msg) { (this.handlers.get(type) || []).forEach(f => f(msg)); }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/v2/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      this.retry = 0;
      this.emit('_open');
      const s = this.session;
      if (s && s.token) this.send({ t: 'resume', token: s.token });
      for (const m of this.queue.splice(0)) this.send(m);
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'rtt') { this.rtt = performance.now() - m.c; return; }
      if (m.t === 'joined') this.session = { token: m.token, code: m.code, id: m.id };
      if (m.t === 'left') this.session = null;
      if (m.t === 'error' && m.code === 'resume_failed') this.session = null;
      this.emit(m.t, m);
    };
    ws.onclose = () => {
      this.open = false;
      this.emit('_close');
      if (this.closedByUser) return;
      const wait = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => {};
    if (!this._rttTimer) this._rttTimer = setInterval(() => this.send({ t: 'rtt', c: performance.now() }), 2000);
  }
  send(m) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
    else if (m.t !== 'pos' && m.t !== 'rtt') this.queue.push(m);
  }
}
