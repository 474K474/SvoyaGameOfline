// Локальный режим: раздаёт сайт и пересылает сообщения между страницей ведущего, ТВ и телефонами.
// Игру ведёт страница ведущего, сервер ничего не хранит и не знает про вопросы.
// Запуск: npm start (или start-local.bat). Нужен только Node.js; интернет не нужен.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

function lanIp() {
  if (process.env.HOST_IP) return process.env.HOST_IP;
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) found.push(n.address);
  return found.find((a) => a.startsWith('192.168.')) || found.find((a) => a.startsWith('10.')) || found[0] || 'localhost';
}
const IP = lanIp();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const BLOCK = /^\/(local|node_modules|test|\.git)(\/|$)/;

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/local.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ local: true, ip: IP, port: PORT }));
  }
  if (url === '/') url = '/index.html';
  const full = path.normalize(path.join(ROOT, url));
  if (!full.startsWith(ROOT) || BLOCK.test(url)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

// ----- ретранслятор: один ведущий, много клиентов -----
const wss = new WebSocketServer({ server, path: '/ws' });
let host = null;
const clients = new Map();
const toHost = (o) => host && host.readyState === 1 && host.send(JSON.stringify(o));

wss.on('connection', (ws) => {
  ws.kind = null;
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'host') {
      if (host && host !== ws) { try { host.close(); } catch {} }
      host = ws; ws.kind = 'host';
      clients.forEach((_, id) => toHost({ from: id, data: null }));
      return;
    }
    if (m.t === 'client') {
      ws.kind = 'client'; ws.cid = String(m.id || '').slice(0, 40) || Math.random().toString(36).slice(2, 8);
      const old = clients.get(ws.cid); if (old && old !== ws) { try { old.close(); } catch {} }
      clients.set(ws.cid, ws);
      return toHost({ from: ws.cid, data: null });
    }
    if (ws.kind === 'client' && m.data) return toHost({ from: ws.cid, data: m.data });
    if (ws.kind === 'host' && m.to !== undefined) {
      const c = clients.get(m.to);
      if (c && c.readyState === 1) c.send(JSON.stringify({ data: m.data }));
    }
  });
  ws.on('close', () => {
    if (ws.kind === 'host' && host === ws) host = null;
    if (ws.kind === 'client' && clients.get(ws.cid) === ws) { clients.delete(ws.cid); toHost({ from: ws.cid, closed: true }); }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\nСвоя игра, локальный режим\nВедущий (откройте на этом компьютере): http://localhost:${PORT}/host.html\nАдрес в сети для телефонов:           http://${IP}:${PORT}/\nЭто окно не закрывайте, пока идёт игра.\n`);
});
module.exports = { server };
