import http from 'node:http';
import { WebSocketServer } from 'ws';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = (process.env.STRIX_SYNC_TOKEN || '').trim();
const ALLOWED_ORIGIN = (process.env.STRIX_ALLOWED_ORIGIN || '*').trim();
const MAX_BODY = Number(process.env.STRIX_MAX_BODY || 20 * 1024 * 1024);
const DATA_DIR = path.join(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const vaultFile = (vault) => path.join(DATA_DIR, encodeURIComponent(vault) + '.json');

/** Reject anything that could escape the data directory or the vault. */
function safeVaultName(value) {
  const vault = String(value || '').trim();
  if (!vault || vault.length > 80) return null;
  if (/[\\/\0-\x1f]/.test(vault) || vault.includes('..')) return null;
  return vault;
}

/** Sync wire paths are relative and slash-separated; never absolute or dotty. */
function safeRelativePath(value) {
  const p = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!p || p.length > 512 || p.includes('\0')) return null;
  if (p.split('/').some((part) => part === '..' || part === '')) return null;
  if (/^[A-Za-z]:/.test(p)) return null;
  return p;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > MAX_BODY) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGIN === '*' ? (origin || '*') : ALLOWED_ORIGIN;
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

function send(req, res, code, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    ...corsHeaders(req.headers.origin),
    ...headers,
  });
  res.end(payload);
}

function authorized(req, url) {
  if (!TOKEN) return true;
  const header = String(req.headers.authorization || '');
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const query = String(url.searchParams.get('token') || '');
  return bearer === TOKEN || query === TOKEN;
}

function readSnapshot(vault) {
  const file = vaultFile(vault);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeSnapshot(vault, snapshot) {
  const file = vaultFile(vault);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(req, res, 204, '');

  if (ALLOWED_ORIGIN !== '*' && req.headers.origin && req.headers.origin !== ALLOWED_ORIGIN) {
    return send(req, res, 403, { ok: false, error: 'Origin not allowed' });
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(req, res, 200, { ok: true, service: 'strix-server', version: '0.2.0', auth: !!TOKEN });
  }

  // Everything below this line needs the shared token when one is configured.
  if ((url.pathname.startsWith('/sync/') || url.pathname === '/collab') && !authorized(req, url)) {
    return send(req, res, 401, { ok: false, error: 'Unauthorized' });
  }

  if (req.method === 'POST' && url.pathname === '/sync/push') {
    try {
      const raw = await readBody(req);
      const data = JSON.parse(raw || '{}');
      const vault = safeVaultName(data.vault || 'default');
      if (!vault) return send(req, res, 400, { ok: false, error: 'Invalid vault name' });
      if (!Array.isArray(data.files)) return send(req, res, 400, { ok: false, error: 'files must be an array' });
      if (data.files.length > 50_000) return send(req, res, 413, { ok: false, error: 'Too many files' });

      const files = [];
      for (const f of data.files) {
        const filePath = safeRelativePath(f?.path);
        if (!filePath) return send(req, res, 400, { ok: false, error: `Invalid file path: ${String(f?.path).slice(0, 80)}` });
        if (typeof f.content !== 'string') return send(req, res, 400, { ok: false, error: 'File content must be a string' });
        files.push({ path: filePath, content: f.content, updatedAt: new Date().toISOString() });
      }

      const snapshot = { vault, updatedAt: new Date().toISOString(), files };
      writeSnapshot(vault, snapshot);
      return send(req, res, 200, { ok: true, vault, files: files.length, updatedAt: snapshot.updatedAt });
    } catch (e) {
      return send(req, res, 400, { ok: false, error: String(e?.message || e) });
    }
  }

  if (req.method === 'GET' && url.pathname === '/sync/pull') {
    const vault = safeVaultName(url.searchParams.get('vault') || 'default');
    if (!vault) return send(req, res, 400, { ok: false, error: 'Invalid vault name' });
    const snapshot = readSnapshot(vault);
    if (!snapshot) return send(req, res, 404, { ok: false, error: 'No snapshot for vault' });
    return send(req, res, 200, snapshot);
  }

  if (req.method === 'GET' && url.pathname === '/sync/status') {
    const vault = safeVaultName(url.searchParams.get('vault') || 'default');
    if (!vault) return send(req, res, 400, { ok: false, error: 'Invalid vault name' });
    const snapshot = readSnapshot(vault);
    return send(req, res, 200, {
      ok: true,
      vault,
      exists: !!snapshot,
      updatedAt: snapshot?.updatedAt ?? null,
      files: snapshot?.files?.length ?? 0,
    });
  }

  send(req, res, 404, { ok: false, error: 'Not found' });
});

const wss = new WebSocketServer({ server, path: '/collab', maxPayload: 2 * 1024 * 1024 });
wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const header = String(req.headers.authorization || '');
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (TOKEN && bearer !== TOKEN && url.searchParams.get('token') !== TOKEN) {
    ws.close(1008, 'Unauthorized');
    return;
  }
  ws.send(JSON.stringify({ type: 'system', message: 'Connected to STRIX collab server' }));
  ws.on('message', (msg) => {
    for (const client of wss.clients) {
      if (client !== ws && client.readyState === 1) client.send(msg.toString());
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`STRIX server running on http://${HOST}:${PORT}`);
  console.log(`- Sync push:   POST http://${HOST}:${PORT}/sync/push`);
  console.log(`- Sync pull:   GET  http://${HOST}:${PORT}/sync/pull?vault=NAME`);
  console.log(`- Sync status: GET  http://${HOST}:${PORT}/sync/status?vault=NAME`);
  console.log(`- Collab WS:   ws://${HOST}:${PORT}/collab`);
  console.log(TOKEN ? '- Auth: shared STRIX_SYNC_TOKEN required.' : '- Auth: disabled. Set STRIX_SYNC_TOKEN before exposing this server.');
  console.log('Safety: bound to localhost by default. Set HOST=0.0.0.0 only on trusted networks.');
});

const shutdown = () => {
  console.log('Shutting down STRIX server.');
  wss.close();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
