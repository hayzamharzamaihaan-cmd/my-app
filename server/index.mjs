import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { WebSocketServer } from 'ws';
import handler, { identity, setupWebSocket } from '../netlify/server/index.mjs';
import { getDb } from '../db/index.ts';
import { getPlayer } from '../netlify/server/core.mjs';
import { verifyToken } from './auth.mjs';
import { onlinePlayerIds, broadcastHacker } from '../netlify/server/realtime.mjs';
import { triggerAttacks, expireAttacks, hackerConfig } from '../netlify/server/hacker.mjs';

const PORT = process.env.PORT || 3000;
const DIST = join(process.cwd(), 'dist');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.map': 'application/json',
};

function serveStatic(res, pathname) {
  let filePath = normalize(join(DIST, pathname));
  if (!filePath.startsWith(DIST)) { res.writeHead(403); res.end('Forbidden'); return; }

  if (!existsSync(filePath) || (existsSync(filePath) && statSync(filePath).isDirectory())) {
    if (existsSync(join(filePath, 'index.html'))) filePath = join(filePath, 'index.html');
    else filePath = join(DIST, 'index.html');
  }

  try {
    const content = readFileSync(filePath);
    const ext = extname(filePath);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (ext === '.html') headers['Cache-Control'] = 'no-cache';
    else if (ext !== '.map') headers['Cache-Control'] = 'public, max-age=3600';
    res.writeHead(200, headers);
    res.end(content);
  } catch {
    const fallback = join(DIST, 'index.html');
    try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(readFileSync(fallback)); }
    catch { res.writeHead(404); res.end('Not found'); }
  }
}

const server = createServer(async (req, res) => {
  // Use x-forwarded-proto/host when behind a reverse proxy (Render, etc.)
  // so that url.origin matches the browser's Origin header for the CSRF check.
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const url = new URL(req.url, `${proto}://${host}`);

  if (url.pathname.startsWith('/api/')) {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach(v => headers.append(key, v));
      else headers.set(key, value);
    }

    let body = undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      body = Readable.toWeb(req);
    }

    const request = new Request(url, { method: req.method, headers, body, duplex: 'half' });

    try {
      const response = await handler(request, {});
      const headersObj = {};
      response.headers.forEach((value, key) => { headersObj[key] = value; });
      res.writeHead(response.status, headersObj);

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch (error) {
      console.error('Server error:', error?.message || error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
    return;
  }

  serveStatic(res, url.pathname === '/' ? '/index.html' : url.pathname);
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', async (req, socket, head) => {
  // Use x-forwarded-proto/host when behind a reverse proxy (Render, etc.)
  // so that url.origin matches the browser's Origin header for the CSRF check.
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const url = new URL(req.url, `${proto}://${host}`);
  if (url.pathname !== '/api/live') { socket.destroy(); return; }

  const cookie = req.headers.cookie || '';
  const token = cookie.match(/(?:^|;\s*)lootlet_token=([\w.-]+)/)?.[1];
  if (!token) { socket.destroy(); return; }

  const account = verifyToken(token);
  if (!account) { socket.destroy(); return; }

  try {
    const db = getDb();
    const player = await getPlayer(db, account.id);
    if (!player || player.suspended) { socket.destroy(); return; }
    const user = { id: account.id, owner: Boolean(account.owner), player };

    wss.handleUpgrade(req, socket, head, ws => {
      setupWebSocket(ws, user);
    });
  } catch {
    socket.destroy();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Lootlet server running on port ${PORT}`);
});

// Hacker Event scheduler — runs every 60s to trigger attacks for online
// players and expire stale attacks. Offline players are never penalised.
setInterval(async () => {
  try {
    const db = getDb();
    const online = onlinePlayerIds();
    await expireAttacks(db, online);
    const newAttacks = await triggerAttacks(db, online);
    for (const attack of newAttacks) {
      broadcastHacker(attack.playerId, { kind: 'hacker-attack' });
    }
  } catch (error) {
    console.error('Hacker Event scheduler error:', error?.message || error);
  }
}, 60_000);
