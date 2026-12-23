// 접속 화면, 로비, 게임 시작과 끝.
import { Net } from './net.js';
import { AudioEngine } from './audio.js';
import { Game } from './game.js';
import { StoryIntro, playOutro } from './story.js';
import { Backdrop } from './backdrop.js';
import { getQuality, setQuality } from './post.js';
import { Manual, Hints } from './help.js';
import { Ash } from './ash.js';
import { ui } from './ui.js';
import { t, applyStatic, toggleLang, onLang, setVar, setLang, getLang } from './i18n.js';
import { CONFIG as C } from '/shared/config.js';
import { autoMapSize } from '/shared/map.js';

const $ = ui.$;
const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const NO_BACKDROP = params.get('nobg') === '1';
const URL_SEED = params.has('seed') ? parseInt(params.get('seed'), 10) : null;

const net = new Net();
// 이 페이지를 열 때의 서버 버전. 방에 들어갈 때 보내서, 그사이 서버가 바뀌었으면 새로고침하라는 알림을 받는다
let pageVer = null;
fetch('/v2/api/version', { cache: 'no-store' }).then(r => r.json()).then(v => { pageVer = v.ver; }).catch(() => {});
const audio = new AudioEngine();
let room = null;
let myId = null;
let game = null;
let screen = 'connect';
let story = null, outro = null;
let backdrop = null;
function startBackdrop() {
  if (backdrop || NO_BACKDROP) return;
  try { backdrop = new Backdrop(); window.__bd = backdrop; } catch (e) { console.warn('backdrop', e); }
}
function stopBackdrop() { if (backdrop) { backdrop.dispose(); backdrop = null; } }

import('./touch.js').then(({ IS_TOUCH }) => {
  if (!IS_TOUCH) return;
  document.body.classList.add('touch-device');
  const el = $('clickToPlay'); el.dataset.i18n = 'tapToPlay'; el.textContent = t('tapToPlay');
  $('helpTip').classList.add('hidden');
});
applyStatic();
if (DEBUG) ui.show('debug');

// ---------------------------------------------------------------- 설명서, 초보 안내, 재, 음악
const manual = new Manual();
const hints = new Hints();
const ash = new Ash($('ash'));
let practice = false;     // 혼자 연습하기 진행 중
let practicePending = false;
const openHelp = (tab) => {
  const wasGame = game && !game.over && !story;
  manual.open(tab, () => { if (wasGame && game && !game.over && !game.touch) ui.show('menu'); });
};
$('helpBtn').onclick = () => { audio.init(); openHelp('goal'); };
$('lobbyHelp').onclick = () => openHelp('goal');
$('menuHelp').onclick = () => { ui.hide('menu'); openHelp('controls'); };
$('hintsToggle').checked = hints.enabled;
$('hintsToggle').onchange = (e) => hints.setEnabled(e.target.checked);
// 3인칭 시점(메뉴, F5, 마우스 휠)
const viewText = () => { $('viewLabel').textContent = getLang() === 'ja' ? '三人称視点（F5・マウスホイール）' : '3인칭 시점(F5, 마우스 휠)'; };
viewText(); onLang(viewText);
$('viewToggle').checked = localStorage.getItem('gmg_view3') === '1';
$('viewToggle').onchange = (e) => { localStorage.setItem('gmg_view3', e.target.checked ? '1' : '0'); if (game) game.setView3(e.target.checked); };
$('music').value = String(audio.music);
$('music').oninput = (e) => audio.setMusic(+e.target.value);
// 첫 입력 뒤 소리를 켜고 메뉴 음악을 튼다(브라우저 자동 재생 정책)
// iOS는 touchend나 click 안에서만 소리를 열어 주므로 여러 입력에 걸어 두고, 소리가 실제로 켜질 때까지 계속 시도한다
const wakeAudio = () => {
  audio.init();
  if (!audio.bgmMode) audio.setBgm(screen === 'game' ? (game && game.introActive ? 'story' : 'play') : 'menu');
  if (audio.ctx && audio.ctx.state === 'running' && audio.silentEl !== undefined) return;
};
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, wakeAudio, { capture: true, passive: true });

// ---------------------------------------------------------------- 언어
$('langBtn').onclick = () => toggleLang();
$('menuLang').onclick = () => toggleLang();
onLang(() => {
  ui.relabelTools();
  if (room) renderLobby();
  if (game) { ui.menuControls(game.me.role); game.updateRoleHud(); }
});

// ---------------------------------------------------------------- 슬라이더 채움(붉게 차오르는 부분)
function paintRange(el) {
  const min = +el.min || 0, max = +el.max || 1;
  el.style.setProperty('--p', ((+el.value - min) / (max - min) * 100) + '%');
}
const paintRanges = () => document.querySelectorAll('input[type=range]').forEach(paintRange);
document.addEventListener('input', (e) => { if (e.target.type === 'range') paintRange(e.target); }, true);

// ---------------------------------------------------------------- 처음 설정(언어 → 안내 → 소리 보정)
// 처음 접속 때 한 번 뜨고, 접속 화면의 '언어 · 소리 설정'이나 게임 메뉴의 '소리 보정'으로 다시 연다.
const Setup = {
  steps: ['lang', 'safety', 'sound'],
  i: 0, only: null,
  open(only) {
    this.only = only || null;
    this.i = only ? this.steps.indexOf(only) : 0;
    if (document.pointerLockElement) document.exitPointerLock();
    this.sync();
    ui.show('setup');
    this.render();
  },
  render() {
    const cur = this.steps[this.i];
    document.querySelectorAll('#setup section').forEach(el => el.classList.toggle('on', el.dataset.step === cur));
    document.querySelectorAll('#setup .steps span').forEach(el => el.classList.toggle('on', el.dataset.s === cur));
    $('setup').querySelector('.steps').style.display = this.only ? 'none' : '';
    $('setupBack').style.visibility = this.only || this.i === 0 ? 'hidden' : 'visible';
    const last = this.only || this.i === this.steps.length - 1;
    $('setupNext').textContent = last ? (this.only ? t('close') : t('setupDone')) : t('next');
    document.querySelectorAll('#setup [data-lang]').forEach(b => b.classList.toggle('sel', b.dataset.lang === getLang()));
    document.querySelectorAll('#setup [data-out]').forEach(b => b.classList.toggle('sel', b.dataset.out === audio.outMode));
  },
  // 슬라이더를 지금 값에 맞춘다
  sync() {
    $('sVolume').value = String(audio.volume);
    $('sMusic').value = String(audio.music);
    $('sSfx').value = String(audio.sfxVol);
    $('sAmb').value = String(audio.ambVol);
    $('sSwap').checked = audio.swapLR;
    paintRanges();
  },
  next() {
    if (this.only || this.i >= this.steps.length - 1) return this.close();
    this.i++; this.render();
  },
  close() {
    try { localStorage.setItem('gmg_setup', '1'); localStorage.setItem('gmg_safety', '1'); } catch {}
    clearInterval(audio.testTimer);
    ui.hide('setup');
    $('volume').value = String(audio.volume); $('music').value = String(audio.music);
    paintRanges();
  },
};
$('setupNext').onclick = () => Setup.next();
$('setupBack').onclick = () => { if (Setup.i > 0) { Setup.i--; Setup.render(); } };
document.querySelectorAll('#setup [data-lang]').forEach(b => { b.onclick = () => { setLang(b.dataset.lang); Setup.render(); setTimeout(() => Setup.next(), 250); }; });
document.querySelectorAll('#setup [data-out]').forEach(b => { b.onclick = () => { audio.setOutMode(b.dataset.out); Setup.render(); }; });
document.querySelectorAll('#setup [data-test]').forEach(b => {
  b.onclick = () => {
    audio.init(); audio.testSound(b.dataset.test);
    b.classList.add('playing'); setTimeout(() => b.classList.remove('playing'), b.dataset.test === 'circle' ? 6500 : 2600);
  };
});
$('sVolume').oninput = (e) => audio.setVolume(+e.target.value);
$('sMusic').oninput = (e) => audio.setMusic(+e.target.value);
$('sSfx').oninput = (e) => audio.setSfx(+e.target.value);
$('sAmb').oninput = (e) => audio.setAmb(+e.target.value);
$('sSwap').onchange = (e) => audio.setSwap(e.target.checked);
$('setupBtn').onclick = () => { audio.init(); Setup.open(); };
$('menuSound').onclick = () => { audio.init(); Setup.open('sound'); };
onLang(() => { if (ui.visible('setup')) Setup.render(); });
let setupDone = false;
try { setupDone = localStorage.getItem('gmg_setup') === '1'; } catch {}
if (!setupDone && params.get('test') !== '1') Setup.open();

// ---------------------------------------------------------------- 접속
try { $('nameInput').value = localStorage.getItem('gmg_name') || ''; } catch {}
const codeFromUrl = params.get('room');
if (codeFromUrl) $('codeInput').value = codeFromUrl.toUpperCase();

function setStatus(msg, ok) {
  const el = $(screen === 'lobby' ? 'lobbyStatus' : 'connectStatus');
  el.textContent = msg || '';
  el.style.color = ok ? 'var(--paper-dim)' : '';
}
function getName() {
  const n = $('nameInput').value.trim();
  if (!n || n.length > C.NAME_MAX) { setStatus(t('err_bad_name')); return null; }
  try { localStorage.setItem('gmg_name', n); } catch {}
  return n;
}
$('createBtn').onclick = () => {
  audio.init();
  const name = getName(); if (!name) return;
  practice = false;
  net.send({ t: 'create', name, ver: pageVer || undefined });
};
// 혼자 연습하기: 방을 만들고 창귀 봇과 5분짜리 판을 바로 시작한다
$('practiceBtn').onclick = () => {
  audio.init();
  const name = getName(); if (!name) return;
  practice = true; practicePending = true;
  net.send({ t: 'create', name, ver: pageVer || undefined });
};
const doJoin = () => {
  audio.init();
  const name = getName(); if (!name) return;
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== C.ROOM_CODE_LEN) { setStatus(t('err_no_room')); return; }
  const s = net.session;
  net.send({ t: 'join', code, name, token: s && s.code === code ? s.token : undefined, ver: pageVer || undefined });
};
$('joinBtn').onclick = doJoin;
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
$('nameInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('createBtn').click(); });

net.on('_open', () => { if (screen === 'connect') setStatus(''); });
net.on('_close', () => setStatus(t('reconnecting'), true));
net.on('error', (m) => {
  // 방이 사라져 이어 하기에 실패했는데 게임 화면에 남아 있으면 멈춘 화면에 갇힌다. 처음 화면으로 돌아간다
  if (m.code === 'resume_failed' && (game || screen === 'lobby')) {
    room = null; myId = null;
    if (game) { game.dispose(); game = null; }
    hideGameOverlays();
    showScreen('connect');
  }
  if (m.code === 'old_web') {
    // 새 버전이 배포됨: 눌러서 새로고침
    setStatus(t('err_old_web'));
    const st = $('connectStatus');
    if (st) { st.style.cursor = 'pointer'; st.onclick = () => location.reload(); }
    return;
  }
  setStatus(t('err_' + m.code, { n: m.max || C.MAX_PLAYERS }));
});
net.on('joined', (m) => { myId = m.id; });
net.on('left', () => {
  room = null; myId = null;
  if (game) { game.dispose(); game = null; }
  hideGameOverlays();
  showScreen('connect');
});

function showScreen(s) {
  screen = s;
  if (s === 'game') stopBackdrop(); else startBackdrop();
  document.body.classList.toggle('in-game', s === 'game');
  ash.setActive(s !== 'game');
  $('redveil').classList.toggle('hidden', s === 'game');
  if (s !== 'game' && audio.ctx) audio.setBgm('menu');
  $('connect').classList.toggle('hidden', s !== 'connect');
  $('lobby').classList.toggle('hidden', s !== 'lobby');
  $('game').classList.toggle('hidden', s !== 'game');
}
function hideGameOverlays() {
  ['intro', 'menu', 'endOverlay', 'clickToPlay', 'clueBox', 'story', 'outro'].forEach(id => ui.hide(id));
  if (story) { story.done = true; clearInterval(story.timer); clearTimeout(story.auto); story = null; }
  if (outro) { outro = null; }
  document.body.classList.remove('cinematic');
}

// ---------------------------------------------------------------- 로비
const durSel = $('setDuration');
function fillDurations() {
  durSel.innerHTML = '';
  for (const s of C.ROUND_CHOICES) {
    const o = document.createElement('option');
    o.value = s; o.textContent = t('minutes', { n: s / 60 });
    durSel.appendChild(o);
  }
}
fillDurations();
onLang(fillDurations);
const delaySel = $('setDelay');
function fillDelay() {
  delaySel.innerHTML = '';
  for (const n of C.GHOST_DELAY_CHOICES) { const o = document.createElement('option'); o.value = n; o.textContent = t('delaySec', { n }); delaySel.appendChild(o); }
}
fillDelay();
onLang(fillDelay);
// 가시거리: 짧을수록 안개가 자욱하다(server.js VIEW_CHOICES)
const viewSel = $('setView');
const VIEW_TEXT = {
  ja: { label: '見通し（霧）', 30: '30m（濃霧）', 45: '45m（濃い霧）', 60: '60m（標準）', 100: '100m（薄い霧）', 200: '200m（晴れ）' },
  ko: { label: '가시거리(안개)', 30: '30m (아주 자욱함)', 45: '45m (자욱함)', 60: '60m (보통)', 100: '100m (옅음)', 200: '200m (맑음)' },
};
function fillView() {
  const T = VIEW_TEXT[getLang()] || VIEW_TEXT.ko, cur = viewSel.value;
  $('viewDistLabel').textContent = T.label;
  viewSel.innerHTML = '';
  for (const v of [30, 45, 60, 100, 200]) { const o = document.createElement('option'); o.value = v; o.textContent = T[v]; viewSel.appendChild(o); }
  viewSel.value = cur || '60';
}
fillView();
onLang(fillView);
const maxSel = $('setMax');
function fillMax() {
  maxSel.innerHTML = '';
  for (const n of C.MAX_PLAYER_CHOICES) { const o = document.createElement('option'); o.value = n; o.textContent = t('personUnit', { n }); maxSel.appendChild(o); }
}
fillMax();
onLang(fillMax);
// 맵 크기: 로비(방장)와 혼자 연습(시작 화면)
const mapSel = $('setMapSize'), practiceMapSel = $('practiceMap');
function fillMapSize() {
  const n = room ? room.players.filter(p => p.connected).length + (room.settings.bots ? 1 : 0) : 1;
  const cur = mapSel.value;
  mapSel.innerHTML = '';
  for (const v of C.MAP_SIZE_CHOICES) {
    const o = document.createElement('option'); o.value = v;
    o.textContent = v === 'auto' ? t('mapAuto', { m: autoMapSize(n, C.MAP_AREA_PER_PLAYER) }) : t('map_' + v);
    mapSel.appendChild(o);
  }
  if (cur) mapSel.value = cur;
  const pcur = practiceMapSel.value;
  practiceMapSel.innerHTML = '';
  for (const v of C.MAP_SIZE_CHOICES) if (v !== 'auto') { const o = document.createElement('option'); o.value = v; o.textContent = t('map_' + v); practiceMapSel.appendChild(o); }
  practiceMapSel.value = pcur || (localStorage.getItem('gmg_practice_map') || '120');
  if (!practiceMapSel.value) practiceMapSel.value = '120';
}
fillMapSize();
onLang(fillMapSize);
practiceMapSel.onchange = () => { try { localStorage.setItem('gmg_practice_map', practiceMapSel.value); } catch {} };
$('setGfx').value = getQuality();
$('menuGfx').value = getQuality();
const onGfx = (e) => {
  setQuality(e.target.value);
  $('setGfx').value = e.target.value; $('menuGfx').value = e.target.value;
  if (backdrop) { stopBackdrop(); startBackdrop(); }
};
$('setGfx').onchange = onGfx;
$('menuGfx').onchange = onGfx;

function renderLobby() {
  if (!room) return;
  const isHost = room.host === myId;
  $('lobbyCode').textContent = room.code;
  const maxP = room.settings.maxPlayers || C.MAX_PLAYERS;
  $('pcount').textContent = `${room.players.length}/${maxP}`;
  if (![...maxSel.options].some(o => +o.value === maxP)) { const o = document.createElement('option'); o.value = maxP; o.textContent = t('personUnit', { n: maxP }); maxSel.appendChild(o); }
  maxSel.value = String(maxP);
  delaySel.value = String(room.settings.ghostDelay || C.GHOST_DELAY_S);
  viewSel.value = String(room.settings.view || 60);
  setVar('delay', room.settings.ghostDelay || C.GHOST_DELAY_S);
  const ul = $('plist');
  ul.innerHTML = '';
  // 창귀 정하기: 방장이 고르는 모드면 이름을 눌러 창귀로 표시/해제
  const pickMode = room.settings.ghostPick === 'host' && !room.settings.bots;
  const picked = new Set(room.settings.ghostIds || []);
  for (const p of room.players) {
    const li = document.createElement('li');
    const n = document.createElement('span'); n.textContent = p.name + (p.id === myId ? '  ·' : '');
    const tag = document.createElement('span'); tag.className = 'tag' + (p.id === room.host ? ' host' : '');
    tag.textContent = p.id === room.host ? t('host') : p.connected ? '' : t('offline');
    li.append(n, tag);
    if (pickMode) {
      const g = document.createElement('span'); g.className = 'tag ghost';
      g.textContent = picked.has(p.id) ? '👹 ' + t('ghostRole') : '';
      li.insertBefore(g, tag);
      li.classList.toggle('isghost', picked.has(p.id));
      if (isHost) {
        li.classList.add('pickable');
        li.onclick = () => {
          const ids = new Set(room.settings.ghostIds || []);
          if (ids.has(p.id)) ids.delete(p.id);
          else if (ids.size < room.players.length - 1 && ids.size < C.GHOST_CHOICES.at(-1)) ids.add(p.id);
          room.settings.ghostIds = [...ids];
          sendSettings();
        };
      }
    }
    ul.appendChild(li);
  }
  if (![...durSel.options].some(o => +o.value === room.settings.duration)) {
    const o = document.createElement('option'); o.value = room.settings.duration; o.textContent = room.settings.duration + 's'; durSel.appendChild(o);
  }
  durSel.value = String(room.settings.duration);
  $('setGhosts').value = String(room.settings.ghosts);
  $('setPick').value = room.settings.ghostPick || 'random';
  $('setBots').checked = !!room.settings.bots;
  fillMapSize();
  mapSel.value = String(room.settings.mapSize || 'auto');
  for (const id of ['setDuration', 'setGhosts', 'setBots', 'setMax', 'setDelay', 'setPick', 'setMapSize', 'setView']) $(id).disabled = !isHost;
  $('setGhosts').disabled = !isHost || pickMode;
  const n = room.players.filter(p => p.connected).length;
  $('startBtn').disabled = !isHost || n < (room.settings.bots ? 1 : C.MIN_PLAYERS);
  $('startBtn').classList.toggle('hidden', !isHost);
  $('lobbyNote').textContent = isHost ? (n < C.MIN_PLAYERS && !room.settings.bots ? t('err_need_players') : pickMode ? (picked.size ? t('pickCount', { n: picked.size }) : t('pickHint')) : '') : t('waitHost');
}
const sendSettings = () => net.send({
  t: 'settings',
  settings: { duration: +durSel.value, maxPlayers: +maxSel.value, ghostDelay: +delaySel.value, view: +viewSel.value, ghosts: $('setGhosts').value === 'auto' ? 'auto' : +$('setGhosts').value, ghostPick: $('setPick').value, ghostIds: (room && room.settings.ghostIds) || [], bots: $('setBots').checked, mapSize: mapSel.value === 'auto' ? 'auto' : +mapSel.value, seed: Number.isInteger(URL_SEED) && URL_SEED > 0 ? URL_SEED : null },
});
durSel.onchange = sendSettings;
$('setGhosts').onchange = sendSettings;
$('setPick').onchange = sendSettings;
$('setBots').onchange = sendSettings;
maxSel.onchange = sendSettings;
mapSel.onchange = sendSettings;
delaySel.onchange = sendSettings;
viewSel.onchange = sendSettings;
$('startBtn').onclick = () => { audio.init(); if (URL_SEED) sendSettings(); net.send({ t: 'start' }); };
$('lobbyLeave').onclick = () => net.send({ t: 'leave' });
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(room.code); $('copyBtn').textContent = t('copied'); setTimeout(() => ($('copyBtn').textContent = t('copy')), 1500); } catch {}
};

let sentSeed = false;
net.on('room', (m) => {
  room = m;
  if (practicePending && m.host === myId && m.state === 'lobby') {
    practicePending = false;
    // 맵이 크면 창귀 봇도 늘린다(넓은 맵에 창귀 하나면 너무 한가하다)
    const pm = +practiceMapSel.value || 120;
    net.send({ t: 'settings', settings: { duration: pm >= 240 ? 600 : 300, ghosts: { 120: 1, 170: 2, 240: 3, 290: 4 }[pm] || 1, bots: true, maxPlayers: 4, ghostDelay: 30, mapSize: pm } });
    setTimeout(() => net.send({ t: 'start' }), 150);
  }
  const needSeed = m.host === myId && URL_SEED && !sentSeed && m.state === 'lobby';
  if (m.state === 'lobby') {
    if (game) { game.dispose(); game = null; }
    hideGameOverlays();
    showScreen('lobby');
    setStatus('');
    renderLobby();
    if (needSeed) { sentSeed = true; sendSettings(); }
  } else if (m.state === 'end' && game && ui.visible('endOverlay')) {
    $('againBtn').disabled = m.host !== myId;
    $('endNote').textContent = m.host === myId ? '' : t('waitHostAgain');
  }
});

// ---------------------------------------------------------------- 게임
net.on('start', (m) => {
  hideGameOverlays();
  showScreen('game');
  if (game && game.over) { game.dispose(); game = null; }
  if (game) game.restartFrom(m);
  else game = new Game({ net, audio, start: m, code: room ? room.code : '', debug: DEBUG, getHost: () => room && room.host === myId, hints, onHelp: () => openHelp(game && game.me.role === 'ghost' ? 'ghost' : 'human') });
  hints.reset();
  hints.force = practice;
  try { localStorage.setItem('gmg_games', String(Number(localStorage.getItem('gmg_games') || 0) + 1)); } catch {}
  game.code = room ? room.code : (net.session || {}).code || '';
  if (DEBUG || params.get('test') === '1') window.__gmg = { game, net, audio };
  if (m.intro > 0.5) {
    // 시작 전 전설 이야기와 규칙. 끝나면 클릭해서 시작
    audio.setBgm('story');
    story = window.__story = new StoryIntro({ game, net, role: m.role, ability: m.ability,
      ghosts: (m.players || []).filter(p => p.role === 'ghost').map(p => ({ name: p.name, me: p.id === (m.you || myId) })), onHelp: () => manual.open(m.role === 'ghost' ? 'ghost' : 'human'),
      onFinish: () => {
        story = null;
        audio.setBgm('play');
        if (game && !game.over) {
          ui.show('clickToPlay');
          hints.trigger(m.role === 'ghost' ? 'start_ghost' : 'start_human');
          if (m.role === 'ghost') setTimeout(() => hints.trigger('ghostAbility'), 14000);
        }
      } });
  } else { ui.show('clickToPlay'); audio.setBgm('play'); }
});
net.on('snap', (m) => game && game.onSnap(m));
net.on('event', (m) => game && game.onEvent(m));
net.on('end', (m) => {
  if (!game) return;
  // 내가 마지막으로 잡혔으면 잡히는 장면을 끝까지 보여 준 뒤 결말로 넘어간다
  if (!game.over) game.ensureLastDeath(m);
  const wait = game.deathLeft || 0;
  if (wait > 0 && !game.over) { game.outroPending = false; setTimeout(() => showEnding(m), wait); return; }
  showEnding(m);
});
function showEnding(m) {
  if (!game) return;
  const resumed = game.over;
  game.end();
  hideGameOverlays();
  audio.playSound(m.winner === 'human' ? 'bell' : 'roar', null, 0.6);
  audio.setBgm('end');
  hints.hide();
  // 결말과 후일담 카드를 보여 준 뒤 기록 화면
  if (resumed) ui.showEnd(m.winner, m.reason, room && room.host === myId, m.stats);
  else outro = playOutro({ winner: m.winner, reason: m.reason, stats: m.stats, isHost: room && room.host === myId, onDone: () => { outro = null; } });
}

$('clickToPlay').onclick = () => game && game.lock();
$('menuResume').onclick = () => game && game.lock();
$('volume').value = String(audio.volume);
$('volume').max = '1';
$('volume').oninput = (e) => audio.setVolume(+e.target.value);
paintRanges();
$('menuLeave').onclick = () => {
  if (confirm(t('leaveConfirm'))) net.send({ t: 'leave' });
};
$('againBtn').onclick = () => net.send({ t: 'restart' });
$('endLeave').onclick = () => net.send({ t: 'leave' });
$('clueClose').onclick = () => ui.hide('clueBox');

// Esc 메뉴는 포인터 잠금 해제로 열린다(game.js). 잠기지 않은 상태에서 Esc를 누르면 메뉴를 닫고 다시 잠근다.
document.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && game && !game.over && ui.visible('menu')) { e.preventDefault(); }
});

// ---------------------------------------------------------------- 연결
setStatus(t('connecting'), true);
net.connect();
startBackdrop();
