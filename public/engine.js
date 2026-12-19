// Combat + physics engine. Pure logic (no DOM) so it can be unit-tested in Node. Runs at a fixed 60 steps/second.
(function (R) {
'use strict';
const B = { u: 1, d: 2, l: 4, r: 8, fp: 16, bp: 32, fk: 64, bk: 128, blk: 256, thr: 512, spc: 1024, sup: 2048 };
const GY = 600, W = 1280, ATK = [16, 32, 64, 128];
const CH = {
  ember: { name: 'EMBER', color: '#ff5a1f', accent: '#ffc400', spd: 4.4, sp: { n: 'Fireball', col: '#ff8a1a', dmg: 9, vx: 9, fz: 0 }, tele: false },
  frost: { name: 'FROST', color: '#35c8ff', accent: '#e8fbff', spd: 4.0, sp: { n: 'Ice Shard', col: '#8fe6ff', dmg: 7, vx: 11, fz: 50 }, tele: true }
};
// s=startup a=active r=recovery (frames), d=damage, h=hit height, hs=hitstun, bs=blockstun, kb=knockback
const MV = {
  fp: { n: 'Front Punch', lvl: 1, s: 5, a: 3, r: 9, d: 5, h: 'high', reach: 80, hs: 15, bs: 9, kb: 3 },
  bp: { n: 'Back Punch', lvl: 2, s: 7, a: 3, r: 12, d: 7, h: 'mid', reach: 85, hs: 17, bs: 10, kb: 4 },
  fk: { n: 'Front Kick', lvl: 3, s: 9, a: 4, r: 14, d: 9, h: 'mid', reach: 105, hs: 19, bs: 12, kb: 5 },
  bk: { n: 'Back Kick', lvl: 4, s: 11, a: 4, r: 16, d: 11, h: 'high', reach: 115, hs: 21, bs: 14, kb: 7 },
  ffp: { n: 'Overhand', lvl: 2, s: 13, a: 4, r: 15, d: 9, h: 'mid', reach: 90, hs: 22, bs: 8, kb: 6 },
  dfp: { n: 'Low Jab', lvl: 1, s: 5, a: 3, r: 10, d: 4, h: 'low', reach: 75, hs: 14, bs: 8, kb: 2 },
  dbp: { n: 'Uppercut', lvl: 3, s: 9, a: 3, r: 20, d: 10, h: 'mid', reach: 70, hs: 30, bs: 6, kb: 2, launch: 1 },
  ffk: { n: 'Heavy Kick', lvl: 3, s: 12, a: 4, r: 18, d: 11, h: 'mid', reach: 110, hs: 24, bs: 10, kb: 9 },
  dbk: { n: 'Sweep', lvl: 4, s: 12, a: 4, r: 20, d: 8, h: 'low', reach: 115, hs: 20, bs: 10, kb: 5, kd: 1 },
  air: { n: 'Air Strike', lvl: 2, s: 3, a: 8, r: 0, d: 7, h: 'air', reach: 75, hs: 18, bs: 10, kb: 5 },
  dash: { n: 'Dash Strike', lvl: 9, s: 8, a: 12, r: 20, d: 12, h: 'mid', reach: 80, hs: 22, bs: 12, kb: 6 },
  tele: { n: 'Teleport Strike', lvl: 9, s: 10, a: 4, r: 20, d: 10, h: 'mid', reach: 90, hs: 20, bs: 10, kb: 5 },
  proj: { n: 'Projectile', lvl: 9, s: 14, a: 0, r: 22 },
  throw: { n: 'Throw', lvl: 9, s: 6, a: 3, r: 26, reach: 70 }
};
const HB = { high: [-165, -110], mid: [-125, -65], low: [-50, 0], air: [-80, 20] };
const clamp = v => Math.max(50, Math.min(W - 50, v));
const ev = (G, t, p) => G.ev.push(Object.assign({ t }, p));

function mk(i, ch, x) {
  return { i, ch, x, y: 0, vx: 0, vy: 0, face: i ? -1 : 1, hp: 100, meter: 0, act: null, stun: 0, bstun: 0, down: 0, dizzy: 0, frozen: 0,
    launched: false, thrown: null, combo: 0, guard: 0, prev: 0, q: 0, qt: 0, cd: 0, hitflash: 0, bl: false, cr: false, dirv: 0, airUsed: false };
}
function create(mode, c0, c1) {
  const G = { mode, ch: [c0, c1], wins: [0, 0], round: 1, t: 0, shake: 0, ev: [] };
  resetRound(G); return G;
}
function resetRound(G) {
  G.f = [mk(0, G.ch[0], 420), mk(1, G.ch[1], 860)]; G.pr = []; G.timer = 99; G.tc = 0; G.phase = 'intro'; G.pt = 0; G.winner = null;
}
function pickMove(f, m, bit, air) {
  if (air) return MV.air;
  const dn = m & B.d, fw = m & (f.face > 0 ? B.r : B.l);
  if (bit === B.fp) return dn ? MV.dfp : fw ? MV.ffp : MV.fp;
  if (bit === B.bp) return dn ? MV.dbp : MV.bp;
  if (bit === B.fk) return fw ? MV.ffk : MV.fk;
  return dn ? MV.dbk : MV.bk;
}

function apply(G, f, o, d, enh, dir) {
  const hh = d.h === 'air' ? 'mid' : d.h;
  const blocked = o.bl && (hh === 'high' || (hh === 'mid' && !o.cr) || (hh === 'low' && o.cr));
  const my = o.y - 100;
  if (blocked) {
    const chip = Math.max(1, Math.round(d.d * 0.15 * (enh ? 1.3 : 1)));
    o.hp = Math.max(1, o.hp - chip); o.bstun = d.bs; o.vx = dir * d.kb * 1.2; o.guard += d.d * 5;
    f.meter = Math.min(300, f.meter + 6); o.meter = Math.min(300, o.meter + 6); f.vx = -dir;
    ev(G, 'block', { x: o.x - dir * 20, y: my, to: o.i });
    if (o.guard >= 100) { o.guard = 0; o.dizzy = 50; o.bstun = 0; ev(G, 'gb', { x: o.x, y: my, to: o.i }); }
    return;
  }
  const cmb = (o.stun > 0 || o.launched || o.dizzy > 0) ? f.combo + 1 : 1; f.combo = cmb;
  const dmg = Math.round(d.d * (enh ? 1.4 : 1) * Math.max(0.35, 1 - 0.08 * (cmb - 1)) * 10) / 10;
  o.hp = Math.max(0, o.hp - dmg); o.act = null; o.frozen = 0; o.dizzy = 0; o.stun = d.hs + (enh ? 4 : 0); o.vx = dir * d.kb;
  if (d.launch) { o.launched = true; o.vy = -13; o.vx = dir * 3; o.stun = 60; }
  else if (d.kd) { o.launched = true; o.vy = -6; o.vx = dir * 6; o.stun = 40; }
  else if (o.launched && cmb <= 8) o.vy = Math.min(o.vy, -6);
  if (d.fz) { o.frozen = d.fz; o.stun = 0; }
  f.meter = Math.min(300, f.meter + 12); o.meter = Math.min(300, o.meter + dmg * 2);
  o.hitflash = 6; G.shake = Math.max(G.shake, dmg >= 9 ? 10 : 4);
  ev(G, 'hit', { x: o.x - dir * 15, y: my, to: o.i, big: dmg >= 9 });
}
function tryHit(G, f, o, A) {
  const d = A.d, dx = (o.x - f.x) * f.face;
  if (o.down > 0 || o.thrown || dx < -20 || dx > d.reach + 28) return;
  const [y0, y1] = HB[d.h], oh = o.cr && o.y === 0 ? 100 : 170;
  if (f.y + y1 < o.y - oh || f.y + y0 > o.y) return;
  A.hit = true; apply(G, f, o, d, A.enh, f.face);
}
function actTick(G, f, o, m) {
  const A = f.act, d = A.d, ground = f.y === 0, dashing = A.k === 'sp' && A.sp === 'dash' && A.t >= d.s && A.t < d.s + d.a;
  A.t++;
  if (ground && !dashing) f.vx = 0;
  if (A.k === 'sp' && A.t === d.s) {
    ev(G, 'special', { x: f.x, y: f.y });
    if (A.sp === 'proj') { const c = CH[f.ch].sp; G.pr.push({ x: f.x + f.face * 50, y: -115, vx: f.face * c.vx * (A.enh ? 1.3 : 1), o: f.i, dmg: c.dmg * (A.enh ? 1.5 : 1), col: c.col, fz: c.fz, enh: A.enh, life: 130 }); }
    if (A.sp === 'tele') { f.x = clamp(o.x - o.face * 80); f.face = o.x >= f.x ? 1 : -1; }
  }
  if (A.k === 'throw') {
    if (A.t >= d.s && A.t < d.s + d.a && !A.hit) {
      const dx = (o.x - f.x) * f.face;
      if (dx > -10 && dx < d.reach && o.y === 0 && !o.thrown && o.down <= 0 && !o.launched) {
        A.hit = true; o.thrown = { t: 0, by: f.i, back: A.back }; o.act = null; o.stun = o.bstun = o.frozen = o.dizzy = 0;
        ev(G, 'throw', { x: o.x, y: -90, to: o.i });
      }
    }
  } else if (A.k === 'atk' || (A.k === 'sp' && A.sp !== 'proj')) {
    if (dashing) f.vx = f.face * 10;
    if (A.t >= d.s && A.t < d.s + d.a && !A.hit) tryHit(G, f, o, A);
  }
  if (A.k === 'atk' && A.hit && f.q && ATK.includes(f.q) && A.t >= d.s && f.y === 0) {   // chain into a heavier normal
    const nx = pickMove(f, m, f.q, false);
    if (nx.lvl > d.lvl) {
      const enh = !!(m & B.sup) && f.meter >= 100; if (enh) f.meter -= 100;
      f.act = { k: 'atk', d: nx, t: 0, hit: false, enh }; f.q = 0; return;
    }
  }
  if (A.t >= d.s + d.a + d.r) f.act = null;
}
function controls(G, f, o, m, ground) {
  const fwB = f.face > 0 ? B.r : B.l, bkB = f.face > 0 ? B.l : B.r, spd = CH[f.ch].spd;
  if (!ground) {
    if (f.q && ATK.includes(f.q) && !f.airUsed) { f.act = { k: 'atk', d: MV.air, t: 0, hit: false, enh: false }; f.airUsed = true; f.q = 0; }
    return;
  }
  f.bl = !!(m & B.blk); f.cr = !!(m & B.d);
  const dir = ((m & B.r) ? 1 : 0) - ((m & B.l) ? 1 : 0); f.dirv = dir;
  const enh = !!(m & B.sup) && f.meter >= 100;
  if (f.q) {
    let a = null;
    if (ATK.includes(f.q)) a = { k: 'atk', d: pickMove(f, m, f.q, false), t: 0, hit: false, enh };
    else if (f.q === B.thr) a = { k: 'throw', d: MV.throw, t: 0, hit: false, back: !!(m & bkB) };
    else if (f.q === B.spc && f.cd === 0) {
      const sp = (m & fwB) ? (CH[f.ch].tele ? 'tele' : 'dash') : 'proj';
      a = { k: 'sp', sp, d: MV[sp], t: 0, hit: false, enh }; f.cd = 45;
    }
    f.q = 0;
    if (a) { if (a.enh) f.meter -= 100; f.act = a; f.bl = false; f.vx = 0; return; }
  }
  if (f.bl || f.cr) { f.vx = 0; return; }
  if (m & B.u) { f.vy = -15; f.vx = dir * spd * 1.15; f.airUsed = false; ev(G, 'jump', {}); return; }
  f.vx = dir * spd;
}
function upd(G, f, o, m) {
  const pr = m & ~f.prev; f.prev = m;
  for (const b of ATK) if (pr & b) { f.q = b; f.qt = 8; }
  if (pr & B.thr) { f.q = B.thr; f.qt = 8; }
  if (pr & B.spc || (pr & B.sup && m & B.spc)) { f.q = B.spc; f.qt = 8; }
  if (f.qt > 0 && --f.qt === 0) f.q = 0;
  if (f.cd > 0) f.cd--; if (f.hitflash > 0) f.hitflash--;
  f.bl = false;
  const ground = f.y === 0 && f.vy === 0; let free = false;
  if (f.thrown) {
    const T = f.thrown, att = G.f[T.by]; T.t++; f.vx = 0; f.x = att.x + att.face * 50;
    if ((pr & B.thr) && T.t <= 14) {   // throw escape
      f.thrown = null; att.act = null; att.vx = -att.face * 6; f.vx = att.face * 6; att.bstun = f.bstun = 10; ev(G, 'tech', { x: f.x, y: -90, to: f.i });
    } else if (T.t >= 14) {
      f.thrown = null; f.hp = Math.max(0, f.hp - 13); f.launched = true; f.vy = -8; f.stun = 30;
      f.vx = att.face * (T.back ? -1 : 1) * 6; if (T.back) f.x = att.x - att.face * 50;
      att.meter = Math.min(300, att.meter + 15); att.combo = 1; G.shake = 12; ev(G, 'hit', { x: f.x, y: -90, to: f.i, big: true });
    }
  } else if (f.frozen > 0) { f.frozen--; f.vx = 0; }
  else if (f.launched) { if (f.stun > 0) f.stun--; }
  else if (f.down > 0) { if (f.down < 9000) f.down--; }
  else if (f.dizzy > 0) { f.dizzy--; f.vx *= 0.8; }
  else if (f.stun > 0) {
    if ((pr & B.sup) && (m & B.blk) && f.meter >= 100) {   // combo breaker
      f.meter -= 100; f.stun = 0; o.vx = (o.x > f.x ? 1 : -1) * 9; o.act = null; o.stun = 14; o.combo = 0; G.shake = 8; ev(G, 'brk', { x: f.x, y: -90, to: f.i });
    } else f.stun--;
  } else if (f.bstun > 0) f.bstun--;
  else free = true;
  if (!free) f.cr = false;
  if (free) { if (f.act) actTick(G, f, o, m); else controls(G, f, o, m, ground); }
  if (free && ground && !f.act) f.face = o.x >= f.x ? 1 : -1;
  // physics
  if (f.y < 0 || f.vy < 0) f.vy += 0.85;
  f.x += f.vx; f.y += f.vy;
  if (f.y > 0) {
    f.y = 0; f.vy = 0; f.airUsed = false;
    if (f.launched) { f.launched = false; f.stun = 0; f.down = f.hp <= 0 ? 99999 : 45; f.vx *= 0.3; G.shake = Math.max(G.shake, 6); ev(G, 'land', {}); }
    else if (f.act) f.vx = 0;
  }
  if (f.y === 0 && !free && !f.launched) f.vx *= 0.82;
  f.x = clamp(f.x);
}
function step(G, masks) {
  G.t++; G.ev = []; if (G.shake > 0) G.shake--;
  const [a, b] = G.f, live = G.phase === 'fight' || (G.phase === 'intro' && false);
  if (G.phase === 'intro') {
    G.pt++; if (G.pt === 55) ev(G, 'round', {});
    if (G.pt >= 120) { G.phase = 'fight'; G.pt = 0; }
  }
  const fight = G.phase === 'fight';
  upd(G, a, b, fight ? masks[0] : 0); upd(G, b, a, fight ? masks[1] : 0);
  if (!a.thrown && !b.thrown && a.y === 0 && b.y === 0) {
    const d = b.x - a.x;
    if (Math.abs(d) < 50) { const s = (50 - Math.abs(d)) / 2, sg = d >= 0 ? 1 : -1; a.x = clamp(a.x - sg * s); b.x = clamp(b.x + sg * s); }
  }
  for (const p of G.pr) {
    p.x += p.vx; p.life--;
    const o = G.f[1 - p.o], oh = o.cr && o.y === 0 ? 100 : 170;
    if (fight && !p.dead && Math.abs(o.x - p.x) < 34 && p.y > o.y - oh && p.y < o.y && o.down <= 0 && !o.thrown) {
      p.dead = true; apply(G, G.f[p.o], o, { d: p.dmg, h: 'high', hs: 22, bs: 12, kb: 4, fz: p.fz }, p.enh, Math.sign(p.vx));
    }
    if (p.x < -50 || p.x > W + 50) p.life = 0;
  }
  G.pr = G.pr.filter(p => p.life > 0 && !p.dead);
  for (const f of G.f) { const o = G.f[1 - f.i]; if (o.stun <= 0 && !o.launched && o.dizzy <= 0 && o.frozen <= 0) f.combo = 0; }
  if (G.mode === 'train' && fight) {
    for (const f of G.f) { if (f.hp < 30 && f.stun === 0 && !f.launched && f.down === 0) f.hp = 100; f.meter = 300; }
    return;
  }
  if (fight) {
    if (++G.tc >= 60) { G.tc = 0; G.timer--; }
    const d0 = a.hp <= 0, d1 = b.hp <= 0;
    if (d0 || d1 || G.timer <= 0) {
      const w = a.hp > b.hp ? 0 : b.hp > a.hp ? 1 : -1;
      if (w < 0) { G.wins[0]++; G.wins[1]++; } else G.wins[w]++;
      G.winner = w; G.phase = 'ko'; G.pt = 0; G.koType = (d0 || d1) ? 'K.O.' : 'TIME!';
      for (const l of G.f) if (l.hp <= 0 && !l.launched) { l.launched = true; l.vy = -9; l.vx = -l.face * 5; l.stun = 60; l.act = null; l.thrown = null; }
      ev(G, 'ko', {}); G.shake = 16;
    }
  } else if (G.phase === 'ko') {
    if (++G.pt >= 170) {
      if (G.wins.some(w => w >= 2)) { G.phase = 'over'; G.pt = 0; G.champ = G.wins[0] > G.wins[1] ? 0 : G.wins[1] > G.wins[0] ? 1 : null; }
      else { G.round++; resetRound(G); }
    }
  }
}
// Simple opponent AI (decides every 10 frames; attack presses last one frame so edge detection works)
function ai(G, i) {
  const f = G.f[i], o = G.f[1 - i], A = f.ai || (f.ai = { t: 0, mv: 0, pr: 0 }); A.t++;
  if (A.t % 10 === 1) {
    const dx = o.x - f.x, d = Math.abs(dx), tw = dx > 0 ? B.r : B.l, aw = dx > 0 ? B.l : B.r, r = Math.random();
    let mv = 0, pr = 0;
    if (o.act && o.act.k === 'atk' && d < 150 && r < 0.55) mv = B.blk | (o.act.d.h === 'low' ? B.d : 0);
    else if (d > 340) { mv = tw; if (r < 0.2) pr = B.spc; else if (r < 0.25) mv |= B.u; }
    else if (d > 120) { mv = tw; if (r < 0.1) pr = B.spc; }
    else if (r < 0.5) { pr = [B.fp, B.bp, B.fk, B.bk][Math.random() * 4 | 0]; mv = Math.random() < 0.3 ? B.d : 0; }
    else if (r < 0.62) pr = B.thr; else if (r < 0.75) mv = aw;
    A.mv = mv; A.pr = pr;
  }
  return A.mv | (A.t % 10 === 1 ? A.pr : 0);
}
const API = { B, CH, MV, GY, W, create, step, ai };
if (typeof module !== 'undefined') module.exports = API; else R.Engine = API;
})(typeof window !== 'undefined' ? window : globalThis);
