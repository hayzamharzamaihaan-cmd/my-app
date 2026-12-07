import { eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { players, records } from '../../db/schema.ts';
import { assert, balance, byId, getPlayer, list, mine, needsOwner, notify, now, num, put, str, update } from './core.mjs';
import { onlinePlayerIds } from './realtime.mjs';

const DEFAULT_TIERS = [
  { name: 'Beginner Defender', min: 0, max: 499, coins: 100, gems: 0, credits: 50 },
  { name: 'Security Specialist', min: 500, max: 549, coins: 250, gems: 1, credits: 100 },
  { name: 'Elite Defender', min: 550, max: 599, coins: 500, gems: 3, credits: 200 },
  { name: 'Master Defender', min: 600, max: 649, coins: 1000, gems: 5, credits: 500 },
  { name: 'Legendary Guardian', min: 650, max: 999999, coins: 2500, gems: 10, credits: 1000 },
];
const STARTING_POINTS = 500;
const STAGE_GRACE = 5000;
const STAGE_TYPES = ['code-sequence', 'memory-lock', 'security-match'];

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
  const pairCount = 4;
  const symbols = Array.from({ length: pairCount }, (_, i) => i);
  const layout = [...symbols, ...symbols].sort(() => Math.random() - 0.5);
  return { type, layout, pairs: pairCount, timeLimit: 45000 };
}

// A defence is three short minigames in sequence. The server owns the answers;
// the client only ever receives the stage it is currently playing.
const generateStages = () => STAGE_TYPES.map(generateMinigame);
const stagePayload = stage => {
  const { timeLimit, ...payload } = stage;
  return payload;
};

const LEGACY_MINS = [0, 50, 100, 200, 500];
const usesLegacyScale = tiers => Array.isArray(tiers) && tiers.length === 5
  && tiers.every((tier, index) => tier.min === LEGACY_MINS[index]) && tiers[0].max === 49;

export async function hackerConfig(db) {
  let config = await byId(db, 'hacker-config', 'platform');
  if (!config) {
    config = await put(db, 'hacker-config', 'system', {
      active: false, paused: false, interval: 30, endedAt: null,
      ends: '2027-01-31T23:59:00.000Z', tiers: DEFAULT_TIERS, lastAttack: 0,
    }, 'active', '', 'platform');
  } else if (usesLegacyScale(config.data.tiers)) {
    // Players now start at 500 Hacker Points, so the original 0–500 scale would
    // place everyone in the top tier from day one. Only untouched defaults move.
    config = await update(db, config, { data: { ...config.data, tiers: DEFAULT_TIERS } });
  }
  return config;
}

export async function hackerInit(db, userId) {
  const existing = await mine(db, 'hacker-player', userId);
  if (existing.length === 0) {
    await put(db, 'hacker-player', userId, {
      credits: 0, points: STARTING_POINTS, attacks: 0, defended: 0, breached: 0,
    }, 'active');
    return true;
  }
  const record = existing[0];
  if (typeof record.data.points !== 'number') {
    await update(db, record, { data: { ...record.data, points: STARTING_POINTS } });
    return true;
  }
  return false;
}

const tierFor = (tiers, points) => [...(tiers || DEFAULT_TIERS)].sort((left, right) => left.min - right.min).reverse().find(tier => points >= tier.min) || null;
const payoutKey = config => `hacker-payout:${config.id}:${config.data.ends}`;

export async function hackerView(db, user) {
  const config = await hackerConfig(db);
  if (user) await hackerInit(db, user.id);

  const playerRecords = user ? await mine(db, 'hacker-player', user.id) : [];
  const playerData = playerRecords[0]?.data ?? { credits: 0, points: 0, attacks: 0, defended: 0, breached: 0 };

  let pendingAttack = null;
  if (user) {
    const attacks = await mine(db, 'hacker-attack', user.id);
    const found = attacks.find(attack => attack.status === 'pending');
    if (found && !Array.isArray(found.data.stages)) {
      await update(db, found, { status: 'cancelled' });
    } else if (found && found.data.expires > Date.now()) {
      const stage = found.data.stages[found.data.index];
      if (stage) {
        pendingAttack = {
          id: found.id,
          stageIndex: found.data.index,
          totalStages: found.data.stages.length,
          expires: found.data.expires,
          timeLimit: stage.timeLimit,
          ...stagePayload(stage),
        };
      }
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
  leaderboard.sort((left, right) => right.points - left.points || right.defended - left.defended);

  const clock = Date.now();
  const interval = (config.data.interval || 30) * 60 * 1000;
  const ended = Boolean(config.data.endedAt) || Date.parse(config.data.ends) < clock;
  const nextAttack = config.data.active && !config.data.paused && !ended
    ? Math.max(clock, (config.data.lastAttack || clock) + interval)
    : null;
  const claimed = user ? (await mine(db, 'hacker-payout', user.id)).find(row => row.related === payoutKey(config)) : null;

  return {
    config: {
      active: config.data.active && !ended, paused: config.data.paused,
      interval: config.data.interval, ends: config.data.ends,
      tiers: config.data.tiers,
    },
    player: user ? playerData : null,
    pendingAttack,
    leaderboard: leaderboard.slice(0, 50),
    nextAttack,
    eventEnded: ended,
    claim: claimed ? { tier: claimed.data.tier, points: claimed.data.points, coins: claimed.data.coins, gems: claimed.data.gems, credits: claimed.data.credits } : null,
    eligible: ended && playerData.attacks > 0 ? Boolean(tierFor(config.data.tiers, playerData.points)) : false,
  };
}

async function resolveAttack(db, attack, success) {
  const playerRecord = (await mine(db, 'hacker-player', attack.owner))[0];
  if (!playerRecord) return null;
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
  return { points: data.points, delta: success ? 5 : -10 };
}

export async function launchAttacks(db, config, onlineIds) {
  const roster = await db.select({ id: players.id }).from(players).where(eq(players.suspended, false));
  const pendingAttacks = await list(db, 'hacker-attack', eq(records.status, 'pending'), 5000);
  const busy = new Set(pendingAttacks.map(attack => attack.owner));
  const newAttacks = [];

  for (const person of roster) {
    if (!onlineIds.has(person.id) || busy.has(person.id)) continue;
    await hackerInit(db, person.id);
    const stages = generateStages();
    const expires = Date.now() + stages[0].timeLimit + STAGE_GRACE;
    const attack = await put(db, 'hacker-attack', person.id, { stages, index: 0, started: Date.now(), expires }, 'pending');
    newAttacks.push({ id: attack.id, playerId: person.id, type: stages[0].type });
  }

  // Only advance the cadence when a round actually launched, so a quiet minute
  // with nobody online does not postpone the next attack.
  if (newAttacks.length) await update(db, config, { data: { ...config.data, lastAttack: Date.now() } });
  return newAttacks;
}

export async function triggerAttacks(db, onlineIds) {
  const config = await hackerConfig(db);
  if (!config.data.active || config.data.paused) return [];
  if (Date.parse(config.data.ends) < Date.now()) {
    if (!config.data.endedAt) await update(db, config, { data: { ...config.data, active: false, paused: false, endedAt: now() } });
    return [];
  }
  const interval = (config.data.interval || 30) * 60 * 1000;
  if (Date.now() - (config.data.lastAttack || 0) < interval) return [];
  return launchAttacks(db, config, onlineIds);
}

export async function expireAttacks(db, onlineIds) {
  const pending = await list(db, 'hacker-attack', eq(records.status, 'pending'), 5000);
  for (const attack of pending) {
    if (attack.data.expires > Date.now()) continue;
    if (onlineIds.has(attack.owner)) await resolveAttack(db, attack, false);
    else await update(db, attack, { status: 'cancelled' });
  }
}

export const hackerActions = {
  async 'hacker.start'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    const ends = Date.parse(config.data.ends) > Date.now() ? config.data.ends : new Date(Date.now() + 7 * 86_400_000).toISOString();
    await update(db, config, { data: { ...config.data, active: true, paused: false, endedAt: null, ends, lastAttack: 0 } });
    return { message: 'Hacker Event started.' };
  },
  async 'hacker.end'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    await update(db, config, { data: { ...config.data, active: false, paused: false, endedAt: now() } });
    return { message: 'Hacker Event ended. Final scores are saved.' };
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
  async 'hacker.attack.now'(db, user) {
    needsOwner(user);
    const config = await hackerConfig(db);
    assert(config.data.active && !config.data.paused, 'Start the event before launching an attack.');
    const launched = await launchAttacks(db, config, onlinePlayerIds());
    return { message: launched.length ? `Attack launched for ${launched.length} online player${launched.length === 1 ? '' : 's'}.` : 'No eligible players are online right now.' };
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
    assert(Array.isArray(attack.data.stages), 'This attack is no longer active.', 409);
    // A repeated submission for a stage that already advanced must never be
    // scored against the next stage, which would breach an innocent defender.
    if (body.stageIndex !== undefined) assert(Number(body.stageIndex) === attack.data.index, 'This minigame was already submitted.', 409);

    const stage = attack.data.stages[attack.data.index];
    assert(stage, 'This attack is already complete.', 409);

    let success = false;
    if (body.timedOut) success = false;
    else if (stage.type === 'code-sequence') {
      assert(Array.isArray(body.sequence), 'Invalid submission.');
      success = body.sequence.length === stage.sequence.length &&
        body.sequence.every((value, index) => value === stage.sequence[index]);
    } else if (stage.type === 'memory-lock') {
      assert(Array.isArray(body.combination), 'Invalid submission.');
      success = body.combination.length === stage.combination.length &&
        body.combination.every((value, index) => value === stage.combination[index]);
    } else if (stage.type === 'security-match') {
      success = Boolean(body.completed);
    }

    if (!success) {
      const outcome = await resolveAttack(db, attack, false);
      return { success: false, complete: true, delta: -10, points: outcome?.points ?? 0, message: 'Vault breached! -10 Hacker Points.' };
    }

    const nextIndex = attack.data.index + 1;
    if (nextIndex >= attack.data.stages.length) {
      const outcome = await resolveAttack(db, attack, true);
      return { success: true, complete: true, delta: 5, points: outcome?.points ?? 0, message: 'Vault defended! +5 Hacker Points.' };
    }

    const next = attack.data.stages[nextIndex];
    const expires = Date.now() + next.timeLimit + STAGE_GRACE;
    await update(db, attack, { data: { ...attack.data, index: nextIndex, expires } });
    return {
      success: true, complete: false, stageIndex: nextIndex, totalStages: attack.data.stages.length,
      stage: { stageIndex: nextIndex, totalStages: attack.data.stages.length, expires, timeLimit: next.timeLimit, ...stagePayload(next) },
      message: `Minigame ${nextIndex} of ${attack.data.stages.length} cleared.`,
    };
  },
  async 'hacker.claim'(db, user) {
    const config = await hackerConfig(db);
    const ended = Boolean(config.data.endedAt) || Date.parse(config.data.ends) < Date.now();
    assert(!config.data.active || ended, 'The event is still running.');
    const record = assert((await mine(db, 'hacker-player', user.id))[0], 'No Hacker Event record found.');
    const tier = assert(tierFor(config.data.tiers, record.data.points || 0), 'You did not reach a reward tier.');
    const key = payoutKey(config);
    assert(!(await mine(db, 'hacker-payout', user.id)).some(row => row.related === key), 'You already claimed this event reward.');
    await put(db, 'hacker-payout', user.id, { tier: tier.name, points: record.data.points || 0, coins: tier.coins, gems: tier.gems, credits: tier.credits }, 'claimed', key);
    if (tier.coins || tier.gems) await balance(db, user.id, `Hacker Event reward — ${tier.name}`, { coins: tier.coins || 0, gems: tier.gems || 0 }, { event: 'hacker' });
    if (tier.credits) await update(db, record, { data: { ...record.data, credits: (record.data.credits || 0) + tier.credits } });
    await notify(db, user.id, `Hacker Event reward claimed: ${tier.name}.`, '/play/hacker');
    return { message: `${tier.name} reward claimed!`, reward: { coins: tier.coins || 0, gems: tier.gems || 0, credits: tier.credits || 0 } };
  },
};
