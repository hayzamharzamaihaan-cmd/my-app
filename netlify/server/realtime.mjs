import { getDb } from '../../db/index.ts';
import { byId } from './core.mjs';
import { roomAccess } from './social.mjs';

const clients = new Set();
const send = (client, payload) => { if (client.socket.readyState === 1) client.socket.send(JSON.stringify(payload)); };
const emit = (test, payload) => { for (const client of clients) if (test(client)) send(client, payload); };
const detach = client => {
  const room = client.island;
  client.island = '';
  client.pose = null;
  if (room) emit(other => other.island === room, { kind: 'depart', id: client.user.id });
};

export function onlinePlayerIds() {
  return new Set([...clients].map(c => c.user.id));
}

export function broadcastHacker(playerId, payload) {
  emit(client => client.user.id === playerId, payload);
}

export function invalidate(signal = {}) {
  if (signal.room) emit(client => client.room === signal.room, { kind: 'chat' });
  if (signal.game) emit(() => true, { kind: 'game', id: signal.game });
  if (signal.island) emit(client => client.island === signal.island, { kind: 'layout' });
  if (signal.radius) for (const client of clients) if (client.island === signal.island) client.radius = signal.radius;
  if (signal.close || signal.leave) for (const client of clients) if (client.island === signal.island && (signal.close || client.user.id === signal.leave)) detach(client);
  if (signal.kick) for (const client of clients) if (client.user.id === signal.kick && (!signal.island || signal.island === client.island)) {
    send(client, { kind: 'removed' });
    if (signal.island) detach(client); else client.socket.close(1008, 'Account restricted');
  }
}

export function setupWebSocket(socket, user) {
  const client = { socket, user, last: 0, room: '', island: '', pose: null };
  clients.add(client);
  send(client, { kind: 'connected' });
  socket.onmessage = async event => {
    try {
      const data = typeof event.data === 'string' ? JSON.parse(event.data) : JSON.parse(event.data.toString());
      if (data.kind === 'ping') return send(client, { kind: 'pong' });
      if (data.kind === 'watch') {
        if (client.roomPending) return;
        client.roomPending = true;
        try { client.room = typeof data.room === 'string' && data.room.length <= 150 && !data.room.startsWith('bot:') && await roomAccess(getDb(), user, data.room) ? data.room : ''; }
        finally { client.roomPending = false; }
      }
      if (data.kind === 'island') {
        if (client.islandPending) return;
        client.islandPending = true;
        try {
          detach(client);
          if (typeof data.id !== 'string' || data.id.length !== 6 || !await roomAccess(getDb(), user, `island:${data.id}`)) return;
          const room = await byId(getDb(), 'island', data.id);
          if (!room) return;
          client.island = room.id; client.radius = 21 + (room.data.tier - 1) * 3;
          for (const peer of clients) if (peer !== client && peer.island === room.id && peer.pose) send(client, peer.pose);
        } finally { client.islandPending = false; }
      }
      if (data.kind === 'pose' && client.island && performance.now() - client.last > 55) {
        const { x, y, z, rotation } = data;
        if (![x, y, z, rotation].every(Number.isFinite) || Math.hypot(x, z) > client.radius || y < 0 || y > 12 || Math.abs(rotation) > 100) return;
        client.last = performance.now();
        client.pose = { kind: 'pose', id: user.id, name: user.player.name, x, y, z, rotation };
        emit(other => other !== client && other.island === client.island && other.user.id !== user.id, client.pose);
      }
    } catch { return; }
  };
  socket.onclose = () => { clients.delete(client); detach(client); };
}
