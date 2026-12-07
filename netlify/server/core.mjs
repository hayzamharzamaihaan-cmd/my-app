import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { randomInt, randomUUID } from 'node:crypto';
import { getDb } from '../../db/index.ts';
import { blooks, ledger, packs, players, records, stock } from '../../db/schema.ts';
import { period } from '../../src/rules.js';

export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const assert = (value, message, status) => { if (!value) throw new AppError(message, status); return value; };
export const now = () => new Date().toISOString();
export const uid = () => randomUUID();
export const first = async query => (await query)[0];
export const str = (value, limit = 100, required = true) => {
  const result = typeof value === 'string' ? value.trim() : '';
  assert((!required || result) && result.length <= limit, `Enter valid text (${limit} characters maximum).`);
  return result;
};
export const num = (value, min = 0, max = 1_000_000) => {
  const result = Number(value);
  assert(Number.isSafeInteger(result) && result >= min && result <= max, `Enter a whole number from ${min} to ${max}.`);
  return result;
};
export const idOf = value => str(value, 120);
export const oneOf = (value, options) => assert(options.includes(value), 'That option is not available.') && value;
export const getPlayer = (db, id) => first(db.select().from(players).where(eq(players.id, id)));
export const getPack = (db, id) => first(db.select().from(packs).where(eq(packs.id, id)));
export const getBlook = (db, id) => first(db.select().from(blooks).where(eq(blooks.id, id)));
export const byId = (db, kind, id) => first(db.select().from(records).where(and(eq(records.kind, kind), eq(records.id, id))));
export const list = (db, kind, filter, limit = 100) => db.select().from(records).where(and(eq(records.kind, kind), filter)).orderBy(desc(records.updated)).limit(limit);
export const mine = (db, kind, owner, limit) => list(db, kind, eq(records.owner, owner), limit);
export const involved = (db, kind, owner, limit) => list(db, kind, or(eq(records.owner, owner), eq(records.related, owner)), limit);
export const related = (db, kind, id, limit) => list(db, kind, eq(records.related, id), limit);
export const put = (db, kind, owner, data = {}, status = '', relatedId = '', id = uid()) =>
  first(db.insert(records).values({ id, kind, owner, related: relatedId, status, data }).returning());
export const update = (db, record, patch) => first(db.update(records).set({ ...patch, updated: now() }).where(eq(records.id, record.id)).returning());
export const notify = (db, to, text, link) => put(db, 'notice', to, { text, link }, 'unread');
export const inventory = (db, owner, kind) => db.select().from(stock).where(and(eq(stock.owner, owner), kind ? eq(stock.kind, kind) : undefined));
export const profiles = async (db, ids) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const found = await db.select({ id: players.id, name: players.name, xp: players.xp, equipped: players.equipped, seen: players.seen, settings: players.settings }).from(players).where(inArray(players.id, unique));
  const equipped = [...new Set(found.flatMap(player => player.equipped.slice(0, 1)))];
  const art = equipped.length ? await db.select({ id: blooks.id, art: blooks.art }).from(blooks).where(inArray(blooks.id, equipped)) : [];
  return Object.fromEntries(found.map(({ id, name, xp, seen, equipped, settings }) => [id, { name, xp, seen: settings.online === false ? null : seen, art: art.find(item => item.id === equipped[0])?.art }]));
};
export const transaction = work => getDb().transaction(async db => {
  await db.execute(sql`select pg_advisory_xact_lock(18279023)`);
  return work(db);
});

export async function balance(db, owner, reason, { coins = 0, gems = 0, xp = 0 } = {}, data = {}) {
  const player = assert(await getPlayer(db, owner), 'Player does not exist.', 404);
  assert(player.coins + coins >= 0 && player.gems + gems >= 0, 'You do not have enough currency.');
  await db.update(players).set({ coins: player.coins + coins, gems: player.gems + gems, xp: player.xp + xp }).where(eq(players.id, owner));
  await db.insert(ledger).values({ owner, reason, coins, gems, xp, data });
}

export async function progress(db, owner, metric, amount = 1) {
  const player = await getPlayer(db, owner);
  const stats = { ...player.stats, [metric]: (player.stats[metric] || 0) + amount };
  for (const scope of ['daily', 'weekly', 'monthly', 'seasonal']) {
    const key = period(scope);
    const existing = stats[scope]?.period === key ? stats[scope] : { period: key };
    stats[scope] = { ...existing, [metric]: (existing[metric] || 0) + amount };
  }
  await db.update(players).set({ stats }).where(eq(players.id, owner));
}

export async function award(db, owner, reason, amounts, data) {
  await balance(db, owner, reason, amounts, data);
  if (amounts.xp) await progress(db, owner, 'xp', amounts.xp);
  const member = (await mine(db, 'member', owner)).find(row => row.status === 'active');
  if (member && amounts.xp) {
    const clan = await byId(db, 'clan', member.related);
    if (clan) {
      const scopes = { ...clan.data.scopes };
      for (const scope of ['weekly', 'monthly', 'seasonal']) {
        const key = period(scope);
        scopes[scope] = { period: key, xp: (scopes[scope]?.period === key ? scopes[scope].xp : 0) + amounts.xp };
      }
      await update(db, clan, { data: { ...clan.data, scopes, xp: (clan.data.xp || 0) + amounts.xp } });
    }
  }
}

// Automatic hourly coin reward. Grants one random 100–1,000 coin reward per
// completed hour bucket a player is eligible for, including catch-up for hours
// missed while offline. Idempotent: each bucket is recorded once under a stable
// `claim:<player>:hourly:<bucket>` key, so reconnects and concurrent requests
// never double-credit. Coins only — kept separate from gems, credits and Hacker
// Points. Runs lazily (on session load) so it needs no Owner Hub config or cron.
export async function grantHourlyRewards(db, player, current = Number(period('hourly'))) {
  if (!player || player.suspended) return { coins: 0, count: 0 };
  const stats = { ...(player.stats || {}) };
  let last = Number(stats.hourlyBucket);
  if (!Number.isFinite(last)) last = current - 1; // first time: eligible for the current hour only
  if (last >= current) return { coins: 0, count: 0 };
  const cap = 168; // at most one week of back-pay per catch-up
  const from = Math.max(last + 1, current - cap + 1);
  let total = 0, count = 0;
  for (let bucket = from; bucket <= current; bucket++) {
    const key = `claim:${player.id}:hourly:${bucket}`;
    const coins = randomInt(100, 1001); // 100–1000 inclusive
    const [inserted] = await db.insert(records).values({ id: key, kind: 'reward', owner: player.id, related: '', status: 'claimed', data: { id: `hourly:${bucket}`, coins } }).onConflictDoNothing().returning();
    if (!inserted) continue; // already granted by a concurrent request
    await balance(db, player.id, 'Hourly reward', { coins });
    total += coins; count++;
  }
  if (count) await db.update(players).set({ stats: { ...stats, hourlyBucket: current } }).where(eq(players.id, player.id));
  return { coins: total, count };
}

export async function changeStock(db, owner, kind, item, delta, meta) {
  const key = and(eq(stock.owner, owner), eq(stock.kind, kind), eq(stock.item, item));
  const current = await first(db.select().from(stock).where(key));
  const quantity = (current?.quantity || 0) + delta;
  assert(quantity >= 0, 'You no longer own that item.', 409);
  if (current) await db.update(stock).set({ quantity, ...(meta ? { meta } : {}) }).where(key);
  else await db.insert(stock).values({ owner, kind, item, quantity, meta: meta ?? {} });
  if (!quantity && kind === 'blook') {
    const player = await getPlayer(db, owner);
    if (player.equipped.includes(item)) await db.update(players).set({ equipped: player.equipped.filter(id => id !== item) }).where(eq(players.id, owner));
  }
  return { quantity, meta: meta ?? current?.meta ?? {} };
}

export const owned = (db, owner, kind, item) => first(db.select().from(stock).where(and(eq(stock.owner, owner), eq(stock.kind, kind), eq(stock.item, item), gt(stock.quantity, 0))));
export const history = (db, owner) => db.select().from(ledger).where(eq(ledger.owner, owner)).orderBy(desc(ledger.id)).limit(40);
export const needsOwner = identity => assert(identity.owner, 'Only the verified owner can do that.', 403);
