import { and, desc, eq, gt } from 'drizzle-orm';
import { getDb } from '../../db/index.ts';
import { packs, players, messages, records } from '../../db/schema.ts';
import { badges, period } from '../../src/rules.js';
import { AppError, assert, byId, first, getPlayer, getPack, grantHourlyRewards, history, idOf, inventory, list, mine, needsOwner, now, num, oneOf, put, related, str, transaction, uid, update } from './core.mjs';
import { hackerView } from './hacker.mjs';
import { bazaarView, collectionView, marketView, myPacks, packActions, packData } from './packs.mjs';
import { chatView, clansView, findPlayers, membership, socialActions, tradesView } from './social.mjs';
import { activeEvents, gamesView, islandsView, leaderboardView, ownerView, worldActions } from './world.mjs';
import { invalidate, setupWebSocket } from './realtime.mjs';
import { botReply } from './bot.mjs';
import { getStore } from '../../server/storage.mjs';
import { verifyToken, getTokenFromRequest, signup, login, setCookie, clearCookie } from '../../server/auth.mjs';

export { setupWebSocket };
export { identity };
const options = { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } };
const publicViews = new Set(['home', 'market', 'bazaar', 'leaderboard', 'clans', 'islands', 'games', 'events']);
const getAssets = () => getStore({ name: 'lootlet-art', consistency: 'strong' });

async function identity(req, context) {
  const token = getTokenFromRequest(req);
  if (!token) return null;
  const account = verifyToken(token);
  if (!account?.id || !account.confirmedAt) return null;
  const db = getDb();
  let player = await getPlayer(db, account.id);
  if (!player) {
    const name = (account.name || '').trim().slice(0, 32) || `Collector-${account.id.slice(0, 5)}`;
    await db.insert(players).values({ id: account.id, name }).onConflictDoNothing();
    player = await getPlayer(db, account.id);
  }
  assert(player && !player.suspended, 'This account is suspended.', 403);
  if (Date.now() - Date.parse(player.seen) > 4 * 60_000) await db.update(players).set({ seen: now() }).where(eq(players.id, player.id));
  return { id: account.id, owner: Boolean(account.owner), player };
}

const settingsKeys = ['coinsAnimation', 'notifications', 'music', 'sound', 'mobile', 'online', 'leaderboards'];
const actions = { ...packActions, ...socialActions, ...worldActions,
  async 'settings.save'(db, user, body) {
    const name = str(body.name, 32);
    const settings = { ...user.player.settings, graphics: oneOf(body.graphics, ['low', 'medium', 'high']), sensitivity: num(body.sensitivity, 1, 10) };
    for (const key of settingsKeys) settings[key] = Boolean(body[key]);
    await db.update(players).set({ settings, name }).where(eq(players.id, user.id));
    return { message: 'Settings saved.' };
  },
  async 'notice.read'(db, user) {
    await db.update(records).set({ status: 'read' }).where(and(eq(records.kind, 'notice'), eq(records.owner, user.id), eq(records.status, 'unread')));
    return {};
  },
  async 'bot.clear'(db, user) {
    await db.delete(messages).where(eq(messages.room, `bot:${user.id}`));
    return { message: 'Private conversation cleared.' };
  },
};

async function state(db, user, url) {
  const view = url.searchParams.get('view') || 'home';
  assert(user || publicViews.has(view), 'Sign in to continue.', 401);
  const owner = user?.id;
  const player = user?.player;
  if (view === 'players') return { players: await findPlayers(db, assert(user, 'Sign in to continue.', 401), str(url.searchParams.get('q'), 32, false)) };
  if (view === 'pack-hub') {
    const other = url.searchParams.get('edit');
    if (other) needsOwner(user);
    return { packs: await myPacks(db, owner), editing: other ? await packData(db, assert(await getPack(db, other), 'Pack not found.', 404)) : null, marketRequests: await mine(db, 'market', owner) };
  }
  if (view === 'market') return (await byId(db, 'config', 'platform'))?.data.marketEnabled === false ? { listings: [], history: [], requests: [], paused: true } : marketView(db, owner);
  if (view === 'bazaar') return { ...await bazaarView(db, owner), collection: owner ? await collectionView(db, owner) : null };
  if (view === 'inventory') return { units: (await inventory(db, owner, 'pack')).filter(row => row.quantity > 0), history: (await history(db, owner)).filter(row => row.reason.startsWith('Pack')) };
  if (view === 'collection') return collectionView(db, owner);
  if (view === 'trade') return { ...await tradesView(db, owner), collection: await collectionView(db, owner) };
  if (view === 'chat') return chatView(db, user, url.searchParams.get('room'));
  if (view === 'clans') return clansView(db, owner);
  if (view === 'islands') return islandsView(db, user);
  if (view === 'games') return gamesView(db, user);
  if (view === 'fishing') return { fish: await inventory(db, owner, 'fish'), cast: (await mine(db, 'cast', owner, 1))[0] };
  if (view === 'leaderboard') return leaderboardView(db, user, url.searchParams.get('scope'));
  if (view === 'owner') return ownerView(db, user);
  if (view === 'profile') {
    const member = await membership(db, owner);
    const clan = member && await byId(db, 'clan', member.related);
    return { ...await collectionView(db, owner), history: await history(db, owner), member, clan: clan?.data.name };
  }
  if (view === 'events') {
    const events = (await list(db, 'event', eq(records.status, 'active'))).filter(row => Date.parse(row.data.ends) > Date.now());
    const entries = owner ? await mine(db, 'event-player', owner) : [];
    const rankings = {};
    for (const event of events) {
      rankings[event.id] = (await Promise.all((await related(db, 'event-player', event.id)).map(async row => {
        const person = await getPlayer(db, row.owner);
        return person?.settings.leaderboards === false ? null : { name: person?.name, score: row.data.score ?? Math.max(0, (person?.stats[event.data.metric] || 0) - row.data.baseline) };
      }))).filter(Boolean).sort((left, right) => right.score - left.score).slice(0, 10);
    }
    return { events, entries, rankings };
  }
  if (view === 'hacker') return hackerView(db, user);
  if (view === 'badges') {
    if (user?.owner) {
      const ownerBadge = (await mine(db, 'badge', user.id)).find(row => row.status === 'awarded' && row.data.badge === 'owner');
      if (!ownerBadge) await put(db, 'badge', user.id, { badge: 'owner' }, 'awarded');
    }
    const playerBadges = user ? (await mine(db, 'badge', user.id)).filter(row => row.status === 'awarded') : [];
    return { badges, earned: playerBadges.map(row => row.data.badge) };
  }
  if (['home', 'rewards', 'achievements', 'settings', 'notifications'].includes(view)) {
    const [claims, notices, settings, events, market, collection, trades, member] = await Promise.all([
      owner ? list(db, 'reward', and(eq(records.owner, owner), gt(records.created, new Date(Date.now() - 8 * 86_400_000).toISOString())), 300) : [],
      owner ? mine(db, 'notice', owner, 40) : [], byId(db, 'config', 'platform'), view === 'home' ? activeEvents(db) : [], view === 'home' ? marketView(db, owner) : {},
      view === 'home' && owner ? collectionView(db, owner) : { groups: [], recent: [], total: 0 }, view === 'home' && owner ? tradesView(db, owner) : {}, view === 'home' && owner ? membership(db, owner) : null,
    ]);
    const config = settings?.data ?? {};
    if (view === 'achievements') return { claims: (await mine(db, 'reward', owner, 1000)).filter(row => row.data.id.startsWith('achievement:')).map(row => row.data.id) };
    return { claims: claims.map(row => row.data.id), notices, rewards: { daily: config.dailyCoins ?? 75, hourlyMin: 100, hourlyMax: 1000, gems: config.dailyGems ?? 2 }, announcement: config.announcement, tagline: config.tagline, maintenance: Boolean(config.maintenance),
      events, featured: config.marketEnabled === false ? [] : (market.listings ?? []).filter(item => item.featured), collection, trades: (trades.trades ?? []).slice(0, 3), clan: member ? (await byId(db, 'clan', member.related))?.data.name : null, featuredIslands: view === 'home' ? (await islandsView(db, user)).islands.filter(row => row.public).slice(0, 3) : [] };
  }
  throw new AppError('Page not found.', 404);
}

function imageType(buffer) {
  const bytes = Buffer.from(buffer);
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
  if (bytes.length >= 20 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw new AppError('Choose a PNG, JPG, JPEG or WEBP image.');
}

async function upload(req, user) {
  const limit = 3 * 1024 * 1024;
  const length = Number(req.headers.get('content-length'));
  assert(!(length > limit), 'Images must be under 3 MB.', 413);
  assert(req.body, 'Choose an image to upload.');
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new AppError('Images must be under 3 MB.', 413); }
    chunks.push(Buffer.from(value));
  }
  const image = Buffer.concat(chunks);
  const type = imageType(image);
  const id = uid();
  await transaction(async db => {
    const latest = await mine(db, 'art', user.id, 50);
    assert(latest.filter(row => Date.now() - Date.parse(row.created) < 3_600_000).length < 50, 'You have reached the hourly artwork upload limit.', 429);
    await put(db, 'art', user.id, { type }, 'uploading', '', id);
  });
  await getAssets().set(id, new Blob([image], { type }));
  await getDb().update(records).set({ status: 'ready' }).where(eq(records.id, id));
  return { id };
}

async function readJson(req) {
  const reader = req.body?.getReader();
  assert(reader, 'Request is missing.');
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 120_000) { await reader.cancel(); throw new AppError('Request is too large.', 413); }
    parts.push(Buffer.from(value));
  }
  try { return JSON.parse(Buffer.concat(parts).toString()); } catch { throw new AppError('Invalid request.'); }
}

export default async function handler(req, context) {
  try {
    const url = new URL(req.url);
    const endpoint = url.pathname.replace(/\/$/, '');
    if (endpoint === '/api/health' && req.method === 'GET') return Response.json({ ok: true }, options);
    if (endpoint === '/api/auth/signup' && req.method === 'POST') {
      const body = await readJson(req);
      try { const result = await signup(body); return setCookie(Response.json({ ok: true, ...result }, options), result.token); }
      catch (error) { return Response.json({ error: error.message }, { ...options, status: error.status || 400 }); }
    }
    if (endpoint === '/api/auth/login' && req.method === 'POST') {
      const body = await readJson(req);
      try { const result = await login(body); return setCookie(Response.json({ ok: true, ...result }, options), result.token); }
      catch (error) { return Response.json({ error: error.message }, { ...options, status: error.status || 400 }); }
    }
    if (endpoint === '/api/auth/logout' && req.method === 'POST') {
      return clearCookie(Response.json({ ok: true }, options));
    }
    if (endpoint.startsWith('/api/art/') && req.method === 'GET') {
      const id = endpoint.split('/').pop();
      assert(/^[a-f0-9-]{36}$/.test(id), 'Image not found.', 404);
      const metadata = assert(await byId(getDb(), 'art', id), 'Image not found.', 404);
      assert(metadata.status === 'ready', 'Image not found.', 404);
      const blob = assert(await getAssets().get(id, { type: 'blob' }), 'Image not found.', 404);
      return new Response(blob, { headers: { 'Content-Type': metadata.data.type, 'Cache-Control': 'public, max-age=86400, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }
    const origin = req.headers.get('origin');
    if (req.method === 'POST') assert(origin === url.origin, 'Cross-origin requests are not allowed.', 403);
    const user = await identity(req, context);
    if (endpoint === '/api/me' && req.method === 'GET') {
      if (!user) return Response.json({ player: null, owner: false, unread: 0, clock: Date.now() }, options);
      // Automatic hourly reward: catch up any owed hourly buckets for this
      // player (including while they were offline) before reporting balances.
      const current = Number(period('hourly'));
      const peek = await getPlayer(getDb(), user.id);
      const behind = peek && !(Number(peek.stats?.hourlyBucket) >= current);
      let player = user.player, hourlyGrant = { coins: 0, count: 0 };
      if (behind) {
        const granted = await transaction(async tx => {
          const fresh = assert(await getPlayer(tx, user.id), 'Player account not found.', 404);
          const grant = await grantHourlyRewards(tx, fresh, current);
          return { player: await getPlayer(tx, user.id), grant };
        });
        player = granted.player; hourlyGrant = granted.grant;
      }
      const db = getDb();
      const withheld = ['suspended'];
      const safe = Object.fromEntries(Object.entries(player).filter(([key]) => !withheld.includes(key)));
      const unread = (await mine(db, 'notice', user.id, 40)).filter(row => row.status === 'unread').length;
      return Response.json({ player: safe, owner: Boolean(user.owner), unread, clock: Date.now(), hourlyGrant }, options);
    }
    const db = getDb();
    if (endpoint === '/api/state' && req.method === 'GET') return Response.json(await state(db, user, url), options);
    assert(user, 'Sign in to continue.', 401);
    if (endpoint === '/api/players' && req.method === 'GET') return Response.json(await findPlayers(db, user, str(url.searchParams.get('q'), 32, false)), options);
    const settings = (await byId(db, 'config', 'platform'))?.data ?? {};
    assert(!settings.maintenance || user.owner, 'Lootlet is currently in maintenance mode.', 503);
    if (endpoint === '/api/art' && req.method === 'POST') return Response.json(await upload(req, user), options);
    if (endpoint === '/api/action' && req.method === 'POST') {
      const body = await readJson(req);
      assert(body && typeof body === 'object' && !Array.isArray(body), 'Invalid request.');
      const action = str(body.action, 50);
      if (settings.marketEnabled === false && (action === 'pack.buy' && body.listing || ['market.submit', 'market.resell'].includes(action))) throw new AppError('The Market is paused.', 503);
      if (settings.chatEnabled === false && action === 'chat.send') throw new AppError('Chat is paused.', 503);
      if (action === 'bot.ask') return Response.json(await botReply(user, body), options);
      assert(Object.hasOwn(actions, action), 'Unknown action.', 404);
      const result = await transaction(async session => {
        const player = assert(await getPlayer(session, user.id), 'Player account not found.', 404);
        assert(!player.suspended, 'This account is suspended.', 403);
        return actions[action](session, { ...user, player }, body);
      });
      if (result.signal) invalidate(result.signal);
      const { signal, ...payload } = result;
      return Response.json(payload, options);
    }
    throw new AppError('Endpoint not found.', 404);
  } catch (error) {
    if (!(error instanceof AppError)) console.error('Lootlet request could not complete:', error?.code ?? error?.name ?? 'UnknownError');
    return Response.json({ error: error instanceof AppError ? error.message : 'Lootlet could not complete the request. Please try again.' }, { ...options, status: error instanceof AppError ? error.status : 500 });
  }
}
