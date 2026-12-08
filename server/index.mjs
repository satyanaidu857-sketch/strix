import http from 'node:http';
import { WebSocketServer } from 'ws';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = path.join(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const vaultFile = (vault) => path.join(DATA_DIR, encodeURIComponent(vault) + '.json');

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 20 * 1024 * 1024) { reject(new Error('Payload too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function send(res, code, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', ...headers });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, '');

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, service: 'strix-server' });
  }

  if (req.method === 'POST' && url.pathname === '/sync/push') {
    try {
      const raw = await readBody(req);
      const data = JSON.parse(raw || '{}');
      const vault = String(data.vault || 'default');
      fs.writeFileSync(vaultFile(vault), JSON.stringify({ vault, updatedAt: new Date().toISOString(), files: data.files || [] }, null, 2));
      return send(res, 200, { ok: true, files: (data.files || []).length });
    } catch (e) {
      return send(res, 400, { ok: false, error: String(e) });
    }
  }

  if (req.method === 'GET' && url.pathname === '/sync/pull') {
    const vault = String(url.searchParams.get('vault') || 'default');
    const f = vaultFile(vault);
    if (!fs.existsSync(f)) return send(res, 404, { ok: false, error: 'No snapshot for vault' });
    return send(res, 200, JSON.parse(fs.readFileSync(f, 'utf8')));
  }

  send(res, 404, { ok: false, error: 'Not found' });
});

const wss = new WebSocketServer({ server, path: '/collab' });
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'system', message: 'Connected to STRIX collab server' }));
  ws.on('message', (msg) => {
    // broadcast to others
    for (const client of wss.clients) {
      if (client !== ws && client.readyState === 1) client.send(msg.toString());
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`STRIX server running on http://${HOST}:${PORT}`);
  console.log(`- Sync push: POST http://${HOST}:${PORT}/sync/push`);
  console.log(`- Sync pull: GET  http://${HOST}:${PORT}/sync/pull?vault=NAME`);
  console.log(`- Collab WS: ws://${HOST}:${PORT}/collab`);
  console.log('Safety: bound to localhost by default. Set HOST=0.0.0.0 only on trusted networks.');
});
