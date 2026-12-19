const { io } = require('socket.io-client'), E = require('../public/engine.js');
const URL = 'http://localhost:' + (process.env.PORT || 3111);
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const conn = () => new Promise(r => { const s = io(URL, { transports: ['websocket'] }); s.on('connect', () => r(s)); });
const join = (s, room, token) => new Promise(r => s.emit('pad:join', { room, token }, r));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const host = await conn(), got = [], st = []; host.on('input', d => got.push(d)); host.on('status', s => st.push(s));
  const room = await new Promise(r => host.emit('host:create', { origin: 'https://arena.example.com' }, r));
  ok(room.url.startsWith('https://arena.example.com/controller.html?room='), 'QR uses public site address when hosted');
  ok(/^[A-Z]{4}$/.test(room.code) && room.qr.startsWith('data:image/png'), 'room ' + room.code + ' created with QR data URL');
  const p1 = await conn(), p2 = await conn(), p3 = await conn();
  const j1 = await join(p1, room.code), j2 = await join(p2, room.code), j3 = await join(p3, room.code);
  ok(j1.ok && j1.p === 0 && j2.ok && j2.p === 1, 'first phone = P1, second = P2');
  ok(!j3.ok && j3.err === 'Room is full', 'third phone rejected: ' + j3.err);
  ok(!(await join(p3, 'ZZZZ')).ok, 'unknown room rejected');
  p1.emit('pad:input', 16 | 8); p2.emit('pad:input', 4 | 1024); p2.emit('pad:input', 'bad'); await wait(150);
  ok(got.some(d => d.p === 0 && d.mask === 24) && got.some(d => d.p === 1 && d.mask === 1028), 'inputs relayed with correct player index');
  ok(got.length === 2, 'invalid input dropped');
  p2.disconnect(); await wait(150);
  ok(st[st.length - 1][1].c === false && got[got.length - 1].mask === 0, 'disconnect reported + inputs zeroed');
  const p2b = await conn(); const jr = await join(p2b, room.code, j2.token);
  await wait(100); ok(jr.ok && jr.p === 1 && st[st.length - 1][1].c === true, 'P2 reconnected into same slot with token');
  const room2 = await new Promise(r => host.emit('host:create', { origin: 'https://arena.example.com' }, r)); ok(room2.code !== room.code, 'new match gets new room id');
  [host, p1, p2b, p3].forEach(s => s.close());
  // engine: AI vs AI to match end
  let G = E.create('aivai', 'ember', 'frost'), n = 0, hits = 0, blocks = 0, specials = 0, throws = 0, maxCombo = 0;
  while (G.phase !== 'over' && n < 60000) { E.step(G, [E.ai(G, 0), E.ai(G, 1)]); n++; G.ev.forEach(e => { if (e.t === 'hit') hits++; if (e.t === 'block') blocks++; if (e.t === 'special') specials++; if (e.t === 'throw') throws++; }); maxCombo = Math.max(maxCombo, G.f[0].combo, G.f[1].combo); }
  ok(G.phase === 'over', `AI match finished in ${(n / 3600).toFixed(1)} min game time, wins ${G.wins}, rounds ${G.round}`);
  console.log({ hits, blocks, specials, throws, maxCombo });
  ok(hits > 10 && blocks > 0 && specials > 0, 'hits, blocks and specials occur');
  // scripted rules
  G = E.create('pvp', 'ember', 'frost'); G.phase = 'fight';
  const [a, b] = G.f; a.x = 500; b.x = 560;
  E.step(G, [E.B.fp, 0]); for (let i = 0; i < 12; i++) E.step(G, [0, 0]); ok(b.hp < 100, 'front punch connects: hp ' + b.hp);
  G = E.create('pvp', 'ember', 'frost'); G.phase = 'fight'; G.f[0].x = 500; G.f[1].x = 560;
  E.step(G, [E.B.fp, E.B.d | E.B.blk]); for (let i = 0; i < 12; i++) E.step(G, [0, E.B.d | E.B.blk]); ok(G.f[1].hp === 100 || G.f[1].hp >= 99, 'crouch block stops a high attack (hp ' + G.f[1].hp + ')');
  G = E.create('pvp', 'ember', 'frost'); G.phase = 'fight'; G.f[0].x = 500; G.f[1].x = 560;
  E.step(G, [E.B.thr, E.B.blk]); for (let i = 0; i < 40; i++) E.step(G, [0, E.B.blk]); ok(G.f[1].hp < 100, 'throw beats block: hp ' + G.f[1].hp);
  G = E.create('pvp', 'ember', 'frost'); G.phase = 'fight'; G.f[0].x = 500; G.f[1].x = 560;
  E.step(G, [E.B.thr, 0]); for (let i = 0; i < 8; i++) E.step(G, [0, i === 3 ? E.B.thr : 0]); ok(G.f[1].hp === 100, 'throw escape works');
})().then(() => setTimeout(() => process.exit(), 100));
