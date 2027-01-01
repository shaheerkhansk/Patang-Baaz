const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
  '/sw.js': ['sw.js', 'text/javascript'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/app-ads.txt': ['app-ads.txt', 'text/plain'],
  '/privacy': ['privacy.html', 'text/html; charset=utf-8'],
  '/.well-known/assetlinks.json': ['assetlinks.json', 'application/json']
};
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const file = Object.hasOwn(FILES, url) && path.join(__dirname, FILES[url][0]);
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': FILES[url][1] });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, maxPayload: 512 });
const waiting = new Map(); // room code -> socket

const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// World is 0..1 on both axes. Player 0 flies from the left, player 1 from the right.
function curve(i, p) {
  const a = { x: i ? .75 : .25, y: .91 }, slack = p.pull ? .02 : .08, pts = [];
  const cx = (a.x + p.x) / 2 + slack * .4, cy = (a.y + p.y) / 2 + slack;
  for (let n = 0; n <= 16; n++) {
    const u = n / 16, v = 1 - u;
    pts.push({ x: v*v*a.x + 2*v*u*cx + u*u*p.x, y: v*v*a.y + 2*v*u*cy + u*u*(p.y + .025) });
  }
  return pts;
}

function cross(p, q) {
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
    const a = p[i], b = p[i+1], c = q[j], d = q[j+1];
    const den = (b.x-a.x)*(d.y-c.y) - (b.y-a.y)*(d.x-c.x);
    if (!den) continue;
    const u = ((c.x-a.x)*(d.y-c.y) - (c.y-a.y)*(d.x-c.x)) / den;
    const v = ((c.x-a.x)*(b.y-a.y) - (c.y-a.y)*(b.x-a.x)) / den;
    if (u > 0 && u < 1 && v > 0 && v < 1) return { x: a.x + u*(b.x-a.x), y: a.y + u*(b.y-a.y) };
  }
  return null;
}

const fresh = i => ({ x: i ? .75 : .25, y: .4, pull: false, since: 0 });

function startMatch(sockets) {
  const room = { sockets, p: [fresh(0), fresh(1)], lives: [3, 3], pecha: null, safe: 2, t: 0 };
  sockets.forEach((ws, i) => { ws.room = room; ws.slot = i; send(ws, { type: 'start', you: i }); });
  room.timer = setInterval(() => tick(room, .05), 50);
}

function endMatch(room) {
  clearInterval(room.timer);
  room.sockets.forEach(ws => { ws.room = null; });
}

function tick(room, dt) {
  room.t += dt;
  room.safe -= dt;
  let event = null;
  const [a, b] = room.p;
  const contact = room.safe <= 0 ? cross(curve(0, a), curve(1, b)) : null;

  if (contact && !room.pecha) room.pecha = { m: .5, at: contact, apart: 0, start: room.t };
  const q = room.pecha;
  if (q) {
    if (contact) {
      q.at = contact;
      q.apart = 0;
      // Whoever answered last with the opposite move (and held it .35s) gains.
      if (a.pull !== b.pull && room.t - q.start > .5) {
        const lead = a.since > b.since ? 0 : 1;
        if (room.t - room.p[lead].since >= .35) q.m += (lead === 0 ? .3 : -.3) * dt;
      }
    } else if ((q.apart += dt) >= .55) {
      room.pecha = null;
      room.safe = 1.5;
      event = { kind: 'escape' };
    }
    if (room.pecha && (q.m >= 1 || q.m <= 0)) {
      const winner = q.m >= 1 ? 0 : 1;
      room.lives[1 - winner]--;
      event = { kind: 'cut', winner, at: q.at };
      room.pecha = null;
      room.safe = 2.5;
    }
  }

  const state = {
    type: 'state', lives: room.lives, event,
    p: room.p.map(({ x, y, pull }) => ({ x, y, pull })),
    pecha: room.pecha && { m: room.pecha.m, at: room.pecha.at }
  };
  room.sockets.forEach(ws => send(ws, state));

  const loser = room.lives.findIndex(n => n <= 0);
  if (loser >= 0) {
    room.sockets.forEach(ws => send(ws, { type: 'over', winner: 1 - loser }));
    endMatch(room);
  }
}

wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    if (m.type === 'join' && !ws.room && ws.code === undefined) {
      const code = String(m.code || '').trim().toUpperCase().slice(0, 12);
      const other = waiting.get(code);
      if (other && other.readyState === 1) {
        waiting.delete(code);
        startMatch([other, ws]);
      } else {
        ws.code = code;
        waiting.set(code, ws);
        send(ws, { type: 'waiting' });
      }
    } else if (m.type === 'move' && ws.room && Number.isFinite(m.x) && Number.isFinite(m.y)) {
      const p = ws.room.p[ws.slot];
      p.x = clamp(m.x, .03, .97);
      p.y = clamp(m.y, .07, .75);
      if (p.pull !== !!m.pull) { p.pull = !!m.pull; p.since = ws.room.t; }
    }
  });
  ws.on('close', () => {
    if (waiting.get(ws.code) === ws) waiting.delete(ws.code);
    const room = ws.room;
    if (!room) return;
    endMatch(room);
    room.sockets.forEach(o => o !== ws && send(o, { type: 'left' }));
  });
});

setInterval(() => wss.clients.forEach(ws => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false;
  ws.ping();
}), 30000);

server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Patang Baaz running'));
