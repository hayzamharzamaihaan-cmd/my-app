import { eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { records } from '../../db/schema.ts';
import { assert, byId, first, getPlayer, list, mine, needsOwner, num, oneOf, put, str, update } from './core.mjs';

const DEFAULT_TIERS = [
  { name: 'Beginner Defender', min: 0, max: 49, coins: 100, gems: 0, credits: 50 },
  { name: 'Security Specialist', min: 50, max: 99, coins: 250, gems: 1, credits: 100 },
  { name: 'Elite Defender', min: 100, max: 199, coins: 500, gems: 3, credits: 200 },
  { name: 'Master Defender', min: 200, max: 499, coins: 1000, gems: 5, credits: 500 },
  { name: 'Legendary Guardian', min: 500, max: 999999, coins: 2500, gems: 10, credits: 1000 },
];

function generateMinigame(type) {
  if (type === 'code-sequence') {
    const length = 4 + Math.floor(Math.random() * 2);
    const sequence = Array.from({ length }, () => randomInt(0, 6));
    return { type, sequence, symbolCount: 6, timeLimit: 30000 };
  }
  if (type === 'memory-lock') {
    const combination = Array.from({ length: 4 }, () => randomInt(0, 10));
    return { type, combination, length: 4, timeLimit: 30000 };
  }
  // security-match
  const pairCount = 4;
  const symbols = Array.from({ length: pairCount }, (_, i) => i);
  const layout = [...symbols, ...symbols].sort(() => Math.random() - 0.5);
  return { type, layout, pairs: pairCount, timeLimit: 45000 };
}

export async function hackerConfig(db) {
  let config = await byId(db, 'hacker-config', 'platform');
  if (!config) {
    config = await put(db, 'hacker-config', 'system', {
      active: false, paused: false, interval: 30,
      ends: '2027-01-31T23:59:00.000Z', tiers: DEFAULT_TIERS, lastAttack: 0,
    }, 'active', '', 'platform');
  }
  return config;
}

export async function hackerInit(db, userId) {
  const existing = await mine(db, 'hacker-player', userId);
  if (existing.length === 0) {
    await put(db, 'hacker-player', userId, {
      credits: 500, points: 0, attacks: 0, defended: 0, breached: 0,
    }, 'active');
    return true;
  }
  return false;
}

export async function hackerView(db, user) {
  const config = await hackerConfig(db);
  if (user) await hackerInit(db, user.id);

  const playerRecords = user ? await mine(db, 'hacker-player', user.id) : [];
  const playerData = playerRecords[0]?.data ?? { credits: 0, points: 0, attacks: 0, defended: 0, breached: 0 };

  let pendingAttack = null;
  if (user) {
    const attacks = await mine(db, 'hacker-attack', user.id);
    const found = attacks.find(a => a.status === 'pending' && a.data.expires > Date.now());
    if (found) {
      pendingAttack = {
        id: found.id,
        type: found.data.type,
        expires: found.data.expires,
        timeLimit: found.data.timeLimit,
        sequence: found.data.sequence,
        combination: found.data.combination,
        layout: found.data.layout,
        symbolCount: found.data.symbolCount,
        length: found.data.length,
        pairs: found.data.pairs,
      };
    }
  }

  const allPlayers = await list(db, 'hacker-player', undefined, 1000);
  const leaderboard = [];
  for (const record of allPlayers) {
    const player = await getPlayer(db, record.owner);
    if (player && !player.suspended) {
      leaderboard.push({
        id: record.owner, name: player.name,
        points: record.data.points || 0,
        defended: record.data.defended || 0,
        breached: record.data.breached || 0,
      });
    }
  }
  leaderboard.sort((a, b) => b.points - a.points);

  const now = Date.now();
  const interval = (config.data.interval || 30) * 60 * 1000;
  const nextAttack = config.data.active && !config.data.paused ? (config.data.lastAttack || now) + interval : null;

  return {
    config: {
      active: config.data.active, paused: config.data.paused,
      interval: config.data.interval, ends: config.data.ends,
      tiers: config.data.tiers,
    },
    player: user ? playerData : null,
    pendingAttack,
    leaderboard: leaderboard.slice(0, 50),
    nextAttack,
    eventEnded: Date.parse(config.data.ends) < now,
  };
}

async function resolveAttack(db, attack, success) {
  const playerRecord = (await mine(db, 'hacker-player', attack.owner))[0];
  if (!playerRecord) return;
  const data = { ...playerRecord.data };
  data.attacks = (data.attacks || 0) + 1;
  if (success) {
    data.points = (data.points || 0) + 5;
    data.defended = (data.defended || 0) + 1;
  } else {
    data.points = Math.max(0, (data.points || 0) - 10);
    data.breached = (data.breached || 0) + 1;
  }
  await update(db, playerRecord, { data });
  await update(db, attack, { status: success ? 'defended' : 'breached' });
}

export async function triggerAttacks(db, onlineIds) {
  const config = await hackerConfig(db);
  if (!config.data.active || config.data.paused) return [];
  if (Date.parse(config.data.ends) < Date.now()) return [];

  const interval = (config.data.interval || 30) * 60 * 1000;
  if (Date.now() - (config.data.lastAttack || 0) < interval) return [];

  const allPlayers = await list(db, 'hacker-player', undefined, 1000);
  const newAttacks = [];

  for (const record of allPlayers) {
    if (!onlineIds.has(record.owner)) continue;
    const existing = (await mine(db, 'hacker-attack', record.owner)).find(a => a.status === 'pending');
    if (existing) continue;

    const types = ['code-sequence', 'memory-lock', 'security-match'];
    const minigameType = types[randomInt(0, 3)];
    const minigame = generateMinigame(minigameType);
    const expires = Date.now() + (minigame.timeLimit || 30000) + 5000;

    const attack = await put(db, 'hacker-attack', record.owner, { ...minigame, expires }, 'pending');
    newAttacks.push({ id: attack.id, playerId: record.owner, type: minigameType });
  }

  await update(db, config, { data: { ...config.data, lastAttack: Date.now() } });
  return newAttacks;
}

export async function expireAttacks(db, onlineIds) {
  const allAttacks = await list(db, 'hacker-attack', undefined, 1000);
  const expired = allAttacks.filter(a => a.status === 'pending' && a.data.expires <= Date.now());
  for (const attack of expired) {
    if (onlineIds.has(attack.owner)) {
      await resolveAttack(db, attack, false);
    } else {
      await update(db, attack, { status: 'cancelled' });
    }
  }
}

export const hackerActions = {
  async 'hacker.start'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    await update(db, config, { data: { ...config.data, active: true, paused: false } });
    return { message: 'Hacker Event started.' };
  },
  async 'hacker.end'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    await update(db, config, { data: { ...config.data, active: false, paused: false } });
    return { message: 'Hacker Event ended.' };
  },
  async 'hacker.pause'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    await update(db, config, { data: { ...config.data, paused: true } });
    return { message: 'Hacker Event paused.' };
  },
  async 'hacker.resume'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    await update(db, config, { data: { ...config.data, paused: false } });
    return { message: 'Hacker Event resumed.' };
  },
  async 'hacker.config'(db, user, body) {
    needsOwner(user);
    const config = await hackerConfig(db);
    const data = { ...config.data };
    if (body.interval) data.interval = num(body.interval, 5, 1440);
    if (body.ends) {
      const ends = new Date(str(body.ends, 40));
      assert(Number.isFinite(ends.getTime()), 'Enter a valid date.');
      data.ends = ends.toISOString();
    }
    if (Array.isArray(body.tiers) && body.tiers.length === 5) {
      data.tiers = body.tiers.map(tier => ({
        name: str(tier.name, 50), min: num(tier.min, 0, 999999), max: num(tier.max, 0, 999999),
        coins: num(tier.coins, 0, 100000), gems: num(tier.gems, 0, 10000), credits: num(tier.credits, 0, 100000),
      }));
    }
    await update(db, config, { data });
    return { message: 'Hacker Event configuration updated.' };
  },
  async 'hacker.attack.result'(db, user, body) {
    const attack = assert(await byId(db, 'hacker-attack', str(body.id, 120)), 'Attack not found.', 404);
    assert(attack.owner === user.id, 'This is not your attack.', 403);
    assert(attack.status === 'pending', 'This attack has already been resolved.', 409);
    assert(attack.data.expires > Date.now(), 'This attack has expired.', 409);

    let success = false;
    if (attack.data.type === 'code-sequence') {
      assert(Array.isArray(body.sequence), 'Invalid submission.');
      success = body.sequence.length === attack.data.sequence.length &&
        body.sequence.every((v, i) => v === attack.data.sequence[i]);
    } else if (attack.data.type === 'memory-lock') {
      assert(Array.isArray(body.combination), 'Invalid submission.');
      success = body.combination.length === attack.data.combination.length &&
        body.combination.every((v, i) => v === attack.data.combination[i]);
    } else if (attack.data.type === 'security-match') {
      success = Boolean(body.completed);
    }

    await resolveAttack(db, attack, success);
    return {
      message: success ? 'Vault defended! +5 Hacker Points.' : 'Vault breached! -10 Hacker Points.',
      success,
    };
  },
};
