// Multiplayer server: rooms, QR codes, phone<->host input relay. No combat logic here (see public/engine.js).
const express = require('express'), http = require('http'), os = require('os'), crypto = require('crypto');
const QR = require('qrcode');
const { Server } = require('socket.io');
const app = express(), srv = http.createServer(app), io = new Server(srv);
const PORT = +process.env.PORT || 3000;
app.use(express.static(__dirname + '/public'));

function lan() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) return i.address;
  return 'localhost';
}
const rooms = new Map();
function newCode() {
  let c;
  do c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');
  while (rooms.has(c));
  return c;
}
const status = r => io.to(r.host).emit('status', r.slots.map(s => ({ c: !!(s && s.sid) })));
function closeRoom(s) {
  const r = rooms.get(s.data.room);
  if (r && r.host === s.id) {
    r.slots.forEach(sl => sl && sl.sid && io.to(sl.sid).emit('closed'));
    rooms.delete(r.code); s.data.room = null;
  }
}

io.on('connection', s => {
  s.on('host:create', async (d, cb) => {
    if (typeof cb !== 'function') return;
    closeRoom(s);
    const code = newCode(), r = { code, host: s.id, slots: [null, null], names: ['', ''] };
    rooms.set(code, r); s.data.room = code;
    let base = `http://${lan()}:${PORT}`;   // local play: phones use the PC's Wi-Fi address
    try { const u = new URL(d && d.origin);  // hosted website: phones use the public address
      if (/^https?:$/.test(u.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) base = u.origin; } catch (e) { }
    const url = `${base}/controller.html?room=${code}`;
    cb({ code, url, qr: await QR.toDataURL(url, { width: 360, margin: 1 }) });
    status(r);
  });
  s.on('host:close', () => closeRoom(s));
  s.on('host:info', d => {
    const r = rooms.get(s.data.room);
    if (!r || r.host !== s.id || !d || !Array.isArray(d.names)) return;
    r.names = d.names.slice(0, 2).map(n => String(n).slice(0, 16));
    r.slots.forEach((sl, i) => sl && sl.sid && io.to(sl.sid).emit('info', { p: i, name: r.names[i] }));
  });
  s.on('host:rumble', d => {
    const r = rooms.get(s.data.room); if (!r || r.host !== s.id || !d) return;
    const sl = r.slots[d.p]; if (sl && sl.sid) io.to(sl.sid).emit('rumble', { ms: Math.min(200, +d.ms || 30) });
  });
  s.on('pad:join', (d, cb) => {
    if (typeof cb !== 'function') return;
    const r = rooms.get(String((d && d.room) || '').toUpperCase().trim());
    if (!r) return cb({ ok: false, err: 'Room not found' });
    let i = r.slots.findIndex(sl => sl && d.token && sl.token === d.token);   // reconnect
    if (i < 0) i = r.slots.findIndex(sl => !sl);                              // first free slot
    if (i < 0) i = r.slots.findIndex(sl => !sl.sid);                          // take over a disconnected slot
    if (i < 0) return cb({ ok: false, err: 'Room is full' });
    const sl = r.slots[i] && r.slots[i].token === d.token ? r.slots[i] : (r.slots[i] = { token: crypto.randomBytes(8).toString('hex') });
    sl.sid = s.id; s.data.room = r.code; s.data.p = i;
    cb({ ok: true, p: i, token: sl.token, name: r.names[i] });
    status(r);
  });
  s.on('pad:input', m => {
    const r = rooms.get(s.data.room);
    if (!r || s.data.p == null || !Number.isInteger(m)) return;
    io.to(r.host).emit('input', { p: s.data.p, mask: m & 4095 });
  });
  s.on('disconnect', () => {
    const r = rooms.get(s.data.room); if (!r) return;
    if (r.host === s.id) return closeRoom(s);
    const sl = r.slots[s.data.p];
    if (sl && sl.sid === s.id) { sl.sid = null; io.to(r.host).emit('input', { p: s.data.p, mask: 0 }); status(r); }
  });
});

srv.listen(PORT, '0.0.0.0', () => {
  console.log(`\nULTIMATE ARENA running\n  Host screen (PC):  http://localhost:${PORT}\n  Phones use:        http://${lan()}:${PORT}  (same Wi-Fi as this PC)\n`);
});
