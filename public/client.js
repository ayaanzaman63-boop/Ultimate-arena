'use strict';
// Host screen: menus, lobby, rendering, audio. Combat itself lives in engine.js.
const { B, CH, GY, W } = Engine;
const cv = document.getElementById('c'), x = cv.getContext('2d'), $ = id => document.getElementById(id), socket = io();
let mode = '', G = null, arena = null, running = false, endShown = false, kb = 0, roomOn = false;
let inputs = [0, 0], slots = [{ c: false }, { c: false }], parts = [], hpS = [100, 100], cshow = [{ n: 0, t: 0 }, { n: 0, t: 0 }];
const ARENAS = [
  { n: 'ANCIENT TEMPLE', a: '#2a1208', b: '#b4561a', gr: '#2b1a10', glow: '#ffb347', pd: -0.3 },
  { n: 'DARK UNDERGROUND', a: '#05050c', b: '#2a2050', gr: '#15121f', glow: '#7a4cff', pd: 0.2 },
  { n: 'FUTURISTIC CITY', a: '#050a1c', b: '#0f6a96', gr: '#0b1522', glow: '#00e5ff', pd: 0.6 },
  { n: 'VOLCANIC BATTLEFIELD', a: '#1a0300', b: '#c22a00', gr: '#220a05', glow: '#ff6a00', pd: -1 }
];
const bg = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * 720, s: 1 + Math.random() * 3, v: .3 + Math.random() }));
arena = ARENAS[3];

// ---------- audio (synthesised, no assets) ----------
let AC;
function ac() { if (!AC) try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } if (AC && AC.state === 'suspended') AC.resume(); }
function tone(f0, f1, d, type, v) { if (!AC) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d); }
function noise(d, v) { if (!AC) return; const n = AC.sampleRate * d | 0, b = AC.createBuffer(1, n, AC.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = AC.createBufferSource(), g = AC.createGain(); g.gain.value = v; s.buffer = b; s.connect(g).connect(AC.destination); s.start(); }
const SFX = { hit: () => { noise(.12, .5); tone(180, 50, .14, 'square', .25); }, block: () => { tone(500, 300, .07, 'square', .2); noise(.05, .2); }, gb: () => tone(300, 60, .5, 'sawtooth', .3), special: () => { tone(200, 900, .35, 'sawtooth', .2); noise(.3, .15); }, throw: () => tone(150, 70, .2, 'triangle', .4), tech: () => tone(900, 1200, .1, 'square', .2), ko: () => { tone(400, 40, 1, 'sawtooth', .4); noise(.6, .4); }, round: () => tone(220, 330, .3, 'square', .25), brk: () => tone(600, 100, .3, 'sawtooth', .3), jump: () => tone(300, 500, .08, 'sine', .1) };

// ---------- menus / lobby ----------
const show = id => ['menu', 'lob', 'end'].forEach(k => $(k).hidden = k !== id);
function openLobby() {
  show('lob'); $('start').disabled = true; $('rc').textContent = '----'; $('qr').removeAttribute('src');
  socket.emit('host:create', { origin: location.origin }, r => { roomOn = true; $('qr').src = r.qr; $('rc').textContent = r.code; $('url').textContent = r.url; });
}
function closeRoom() { if (roomOn) socket.emit('host:close'); roomOn = false; inputs = [0, 0]; slots = [{ c: false }, { c: false }]; }
function toMenu() { running = false; G = null; endShown = false; closeRoom(); show('menu'); }
$('m-pvp').onclick = () => { ac(); openLobby(); };
$('m-ai').onclick = () => { ac(); startMatch('pvai'); };
$('m-tr').onclick = () => { ac(); startMatch('train'); };
$('m-aa').onclick = () => { ac(); startMatch('aivai'); };
$('lback').onclick = toMenu; $('mm').onclick = toMenu;
$('start').onclick = () => { ac(); startMatch('pvp'); };
$('rm').onclick = () => { ac(); startMatch(mode); };
socket.on('status', s => {
  s.forEach((p, i) => { const o = slots[i]; p.re = p.c && o.was && !o.c; p.was = o.was || p.c; slots[i] = p; });
  slots.forEach((p, i) => { const e = $('s' + i); e.className = 'sl ' + (p.c ? 'on' : 'off'); e.textContent = `PLAYER ${i + 1} — ` + (p.c ? (p.re ? 'RECONNECTED' : 'CONNECTED') : p.was ? 'DISCONNECTED, WAITING' : 'WAITING FOR PHONE'); });
  $('start').disabled = !(slots[0].c && slots[1].c);
});
socket.on('input', d => { inputs[d.p] = d.mask; });
function startMatch(m) {
  mode = m; G = Engine.create(m, 'ember', 'frost'); arena = ARENAS[Math.random() * 4 | 0]; running = true; endShown = false; parts = []; hpS = [100, 100]; show('');
  if (roomOn) socket.emit('host:info', { names: [CH.ember.name, CH.frost.name] });
}
const KM = { KeyA: 4, KeyD: 8, KeyW: 1, KeyS: 2, KeyJ: 16, KeyK: 32, KeyU: 64, KeyI: 128, KeyL: 256, KeyO: 512, KeyP: 1024, KeyH: 2048 };
addEventListener('keydown', e => { ac(); if (KM[e.code]) { kb |= KM[e.code]; e.preventDefault(); } });
addEventListener('keyup', e => { if (KM[e.code]) kb &= ~KM[e.code]; });

// ---------- loop ----------
const paused = () => mode === 'pvp' && running && !(slots[0].c && slots[1].c);
function onEv(e) {
  (SFX[e.t] || (() => { }))();
  if (e.t === 'hit' || e.t === 'block' || e.t === 'throw') for (let i = 0; i < (e.big ? 16 : 8); i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 6; parts.push({ x: e.x, y: GY + e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 22, c: e.t === 'block' ? '#8cf' : '#ffd27a' }); }
  if (roomOn && e.to != null && (e.t === 'hit' || e.t === 'block' || e.t === 'gb')) socket.emit('host:rumble', { p: e.to, ms: e.t === 'hit' ? (e.big ? 90 : 40) : 20 });
}
function tick() {
  const m0 = mode === 'aivai' ? Engine.ai(G, 0) : (inputs[0] | kb);
  const m1 = mode === 'pvp' ? inputs[1] : (mode === 'pvai' || mode === 'aivai') ? Engine.ai(G, 1) : 0;
  Engine.step(G, [m0, m1]); G.ev.forEach(onEv);
  G.f.forEach((f, i) => { if (f.combo >= 2) cshow[i] = { n: f.combo, t: 70 }; else if (cshow[i].t > 0) cshow[i].t--; });
  if (G.phase === 'over' && !endShown) {
    endShown = true;
    $('et').textContent = G.champ == null ? 'DRAW' : `PLAYER ${G.champ + 1} — ${CH[G.ch[G.champ]].name} WINS`;
    setTimeout(() => { if (G && endShown) show('end'); }, 600);
  }
}
let last = performance.now(), acc = 0;
function loop(ts) {
  acc += Math.min(100, ts - last); last = ts;
  while (acc >= 1000 / 60) { acc -= 1000 / 60; if (G && running && !paused()) tick(); }
  render(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- rendering ----------
const L = (a, b, c, d, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
const dot = (a, b, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
function drawBg() {
  const g = x.createLinearGradient(0, 0, 0, GY); g.addColorStop(0, arena.a); g.addColorStop(1, arena.b); x.fillStyle = g; x.fillRect(0, 0, W, 720);
  const t = performance.now() / 1000, rg = x.createRadialGradient(640, 330, 20, 640, 330, 300 + Math.sin(t) * 20); rg.addColorStop(0, arena.glow); rg.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalAlpha = .55; x.fillStyle = rg; x.fillRect(0, 0, W, GY); x.globalAlpha = 1;
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(0,0,0,.38)'; x.fillRect(i * 170 - 40, GY - 220 - (i % 3) * 80, 70, 400); }
  for (const p of bg) { p.y += p.v * arena.pd; p.x += Math.sin(t + p.s) * .3; if (p.y < -5) p.y = 725; if (p.y > 725) p.y = -5; x.globalAlpha = .6; dot(p.x, p.y, p.s, arena.glow); }
  x.globalAlpha = 1; x.fillStyle = arena.gr; x.fillRect(0, GY, W, 120); x.fillStyle = arena.glow; x.globalAlpha = .5; x.fillRect(0, GY, W, 3); x.globalAlpha = 1;
}
const ext = A => { const d = A.d, t = A.t; return t < d.s ? t / d.s * .7 : t < d.s + d.a ? 1 : d.r ? Math.max(0, 1 - (t - d.s - d.a) / d.r) : 0; };
function drawF(f) {
  const c = CH[f.ch], A = f.act;
  x.save(); x.translate(f.x, GY + f.y); x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.ellipse(0, -f.y, 44, 9, 0, 0, 7); x.fill(); x.scale(f.face, 1);
  const lying = f.down > 0;
  if (lying) { x.translate(55, -14); x.rotate(-Math.PI / 2); } else if (f.launched) { x.translate(0, -80); x.rotate(-.9); x.translate(0, 80); }
  const won = G.phase !== 'fight' && G.phase !== 'intro' && G.winner === f.i && !lying;
  const cr = f.cr && f.y === 0 && !lying, hip = cr ? 48 : 86, sh = -hip - 60, lean = (f.stun > 0 && !f.launched) ? -14 : (A && A.sp === 'dash' ? 18 : 0);
  const col = f.hitflash > 0 ? '#fff' : f.frozen > 0 ? '#9ee7ff' : c.color, pants = f.frozen > 0 ? '#79aabb' : '#16161d';
  const sw = (f.y === 0 && f.dirv && !A) ? Math.sin(G.t * .3) * 16 : 0;
  let bf = [-22 + sw, 0], ff = [22 - sw, 0];
  if (f.y < 0) { bf = [-14, -hip + 46]; ff = [24, -hip + 30]; } if (cr) { bf = [-26, 0]; ff = [26, 0]; }
  const kick = A && A.k === 'atk' && /Kick|Sweep/.test(A.d.n), punch = A && A.k === 'atk' && /Punch|Overhand|Jab|Uppercut/.test(A.d.n);
  if (kick) { const p = ext(A), ty = { high: -130, mid: -92, low: -12 }[A.d.h] || -50; ff = [22 + (A.d.reach * .9 - 22) * p, ty * p]; }
  L(0, -hip, bf[0], bf[1], pants, 15); L(0, -hip, ff[0], ff[1], pants, 15); dot(bf[0], bf[1], 8, c.accent); dot(ff[0], ff[1], 8, c.accent);
  L(0, -hip, lean * .6, sh, col, 26); L(-13, -hip + 2, 13, -hip + 2, c.accent, 8);
  let bh = [-14, sh + 40], fh = [28, sh + 34];
  if (f.bl) { bh = [22, sh - 2]; fh = [30, sh - 8]; }
  if (won) { bh = [-18, sh - 60]; fh = [20, sh - 64]; }
  if (punch) { const p = ext(A), ty = { high: sh - 4, mid: sh + 30, low: -30 }[A.d.h]; fh = [28 + (A.d.reach * .85 - 28) * p, (sh + 34) + (ty - (sh + 34)) * p]; }
  if (A && (A.k === 'throw' || A.sp === 'proj' || (A.d && A.d.n === 'Air Strike'))) { fh = [58, sh + 20]; bh = [46, sh + 26]; }
  L(lean * .6, sh + 6, bh[0], bh[1], col, 14); dot(bh[0], bh[1], 8, c.accent);
  const hx = lean, hy = sh - 22; dot(hx, hy, 17, '#e8c9a8'); x.fillStyle = c.accent; x.fillRect(hx - 17, hy - 9, 34, 7);
  x.fillStyle = col; for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(hx + i * 9 - 6, hy - 14); x.lineTo(hx + i * 9, hy - 34 - (i === 0 ? 8 : 0)); x.lineTo(hx + i * 9 + 6, hy - 14); x.fill(); }
  x.fillStyle = '#111'; x.fillRect(hx + 5, hy - 1, 8, 4);
  L(lean * .6, sh + 6, fh[0], fh[1], col, 14); dot(fh[0], fh[1], 9, c.accent);
  x.restore();
}
function drawProj(p) {
  x.save(); x.shadowColor = p.col; x.shadowBlur = 30; const g = x.createRadialGradient(p.x, GY + p.y, 2, p.x, GY + p.y, 30); g.addColorStop(0, '#fff'); g.addColorStop(.4, p.col); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.beginPath(); x.arc(p.x, GY + p.y, 30, 0, 7); x.fill(); x.globalAlpha = .4; x.beginPath(); x.arc(p.x - p.vx * 3, GY + p.y, 22, 0, 7); x.fill(); x.restore();
}
function txt(s, a, b, sz, col, al) { x.font = `${sz}px Impact,'Arial Black',sans-serif`; x.textAlign = al || 'center'; x.lineWidth = 6; x.strokeStyle = '#000'; x.strokeText(s, a, b); x.fillStyle = col; x.fillText(s, a, b); }
function hud() {
  for (let i = 0; i < 2; i++) {
    const f = G.f[i], bx = i ? 720 : 60, w = 500; hpS[i] += (f.hp - hpS[i]) * .06;
    x.fillStyle = '#000'; x.fillRect(bx - 4, 36, w + 8, 34);
    const fillAt = (v, col) => { x.fillStyle = col; const ww = w * Math.max(0, v) / 100; x.fillRect(i ? bx + w - ww : bx, 40, ww, 26); };
    fillAt(hpS[i], '#e8d34a'); fillAt(f.hp, f.hp < 30 ? '#ff2a1a' : '#38d66b');
    txt(CH[G.ch[i]].name, i ? bx + w : bx, 28, 26, '#fff', i ? 'right' : 'left');
    for (let k = 0; k < 3; k++) { const sx = i ? bx + w - (k + 1) * 166 : bx + k * 166, v = Math.max(0, Math.min(100, f.meter - k * 100)); x.fillStyle = '#111'; x.fillRect(sx, 76, 160, 11); x.fillStyle = v >= 100 ? '#ff9d1f' : '#a5521a'; const ww = 160 * v / 100; x.fillRect(i ? sx + 160 - ww : sx, 76, ww, 11); }
    for (let k = 0; k < 2; k++) { dot(i ? bx + w - 12 - k * 26 : bx + 12 + k * 26, 106, 9, k < G.wins[i] ? '#ff9d1f' : '#2a1a18'); }
    const cs = cshow[i]; if (cs.t > 0) txt(cs.n + ' HITS', i ? 1220 : 60, 190, 44, '#ff9d1f', i ? 'right' : 'left');
  }
  txt(G.mode === 'train' ? '∞' : String(Math.max(0, G.timer)), 640, 66, 50, '#fff');
  txt(arena.n, 640, 700, 18, '#ffffff88');
}
function render() {
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, 720);
  if (!G) { drawBg(); return; }
  const sk = G.shake; x.save(); if (sk > 0) x.translate((Math.random() - .5) * sk, (Math.random() - .5) * sk);
  drawBg(); G.pr.forEach(drawProj); G.f.forEach(drawF);
  for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += .3; p.l--; x.globalAlpha = Math.max(0, p.l / 22); dot(p.x, p.y, 3, p.c); } x.globalAlpha = 1; parts = parts.filter(p => p.l > 0);
  x.restore(); hud();
  if (G.phase === 'intro') { if (G.pt < 55) txt(G.round === 3 || (G.wins[0] === 1 && G.wins[1] === 1) ? 'FINAL ROUND' : 'ROUND ' + G.round, 640, 340, 110, '#ff9d1f'); else if (G.pt < 100) txt('FIGHT!', 640, 340, 130, '#ff3b1f'); }
  if (G.phase === 'ko' && G.pt < 150) txt(G.koType, 640, 340, 150, '#ff3b1f');
  if (paused()) { x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(0, 0, W, 720); txt('PLAYER ' + (slots[0].c ? 2 : 1) + ' DISCONNECTED', 640, 340, 70, '#fff'); txt('Waiting for the phone to reconnect…', 640, 400, 30, '#ff9d1f'); }
}
