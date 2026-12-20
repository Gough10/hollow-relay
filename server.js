// The Hollow relay server: forwards messages between players in the same room code.
const http = require('http');
const { WebSocketServer } = require('ws');

const server = http.createServer((req, res) => { res.writeHead(200); res.end('The Hollow relay is running'); });
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
const rooms = new Map();

wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  const room = (u.searchParams.get('room') || '').slice(0, 32);
  const id = (u.searchParams.get('id') || '').slice(0, 16);
  if (!room || !id) return ws.close();
  let peers = rooms.get(room);
  if (!peers) { peers = new Map(); rooms.set(room, peers); }
  if (peers.size >= 8 || peers.has(id)) return ws.close();
  for (const [pid, p] of peers) {
    ws.send(JSON.stringify({ j: pid }));
    if (p.readyState === 1) p.send(JSON.stringify({ j: id }));
  }
  peers.set(id, ws);
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    const out = JSON.stringify({ t: m.t, d: m.d, f: id });
    if (m.to) {
      const p = peers.get(m.to);
      if (p && p.readyState === 1) p.send(out);
    } else {
      for (const [pid, p] of peers) if (pid !== id && p.readyState === 1) p.send(out);
    }
  });
  ws.on('close', () => {
    peers.delete(id);
    if (!peers.size) rooms.delete(room);
    else for (const p of peers.values()) if (p.readyState === 1) p.send(JSON.stringify({ l: id }));
  });
});

// keep connections alive on free hosts
setInterval(() => wss.clients.forEach(c => { try { c.ping(); } catch (e) {} }), 25000);
server.listen(process.env.PORT || 8080);
