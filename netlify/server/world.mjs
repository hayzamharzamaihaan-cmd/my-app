import { and, count, desc, eq, gt, gte, inArray, or, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { blooks, ledger, packs, players, records } from '../../db/schema.ts';
import { achievements, badges, fishLevel, level, locations, missions, modes, period, props, quizzes } from '../../src/rules.js';
import { assert, award, balance, byId, changeStock, first, getBlook, getPlayer, idOf, inventory, list, mine, needsOwner, notify, now, num, oneOf, progress, put, related, str, uid, update } from './core.mjs';
import { blocked, roomCode } from './social.mjs';
import { discover } from './packs.mjs';
import { hackerActions } from './hacker.mjs';

const active = eq(records.status, 'active');
const configuration = async db => (await byId(db, 'config', 'platform'))?.data ?? {};
export const activeEvents = async db => (await list(db, 'event', active)).filter(row => Date.parse(row.data.starts) <= Date.now() && Date.parse(row.data.ends) > Date.now());
const counter = async query => Number((await query)[0]?.value ?? 0);
const uniqueCode = async (db, kind) => { let code; do code = roomCode(); while (await byId(db, kind, code)); return code; };
const gameWindow = row => row.data.clock || 10_000;
const eventDate = value => {
  const date = new Date(str(value, 40));
  assert(Number.isFinite(date.getTime()), 'Enter a valid date.');
  return date.toISOString();
};
const makeRounds = (mode, length) => Array.from({ length }, (_, index) => {
  if (mode === 'Quiz Rush') return { ...quizzes[index % quizzes.length] };
  if (mode === 'Blook Battle') { const moves = ['Leaf', 'Stone', 'Blade']; const foe = randomInt(3); return { question: `Opponent plays ${moves[foe]}. Leaf covers Stone, Stone breaks Blade, Blade cuts Leaf.`, options: moves, answer: (foe + 2) % 3 }; }
  const target = randomInt(9);
  const symbols = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  if (mode === 'Coin Sprint') return { question: `Find coin ${target + 1} before the others!`, options: symbols, answer: target };
  const icon = ['Amber', 'Emerald', 'Ruby', 'Sapphire', 'Silver', 'Pearl', 'Jade', 'Opal', 'Onyx'];
  return { question: `Collect ${icon[target]}!`, options: icon, answer: target };
});

export async function gamesView(db, user) {
  const games = await list(db, 'game', or(eq(records.status, 'lobby'), eq(records.status, 'running')));
  const own = user ? (await mine(db, 'game-player', user.id)).filter(row => row.status === 'active') : [];
  const joined = await Promise.all(own.map(row => byId(db, 'game', row.related)));
  const visible = [...new Map([...games.filter(row => row.data.public && row.status === 'lobby'), ...joined.filter(Boolean)].map(row => [row.id, row])).values()];
  return { games: await Promise.all(visible.map(async row => {
    const members = (await related(db, 'game-player', row.id)).filter(entry => entry.status === 'active');
    const participant = members.find(entry => entry.owner === user?.id);
    const round = row.status === 'running' && Math.floor((Date.now() - row.data.started) / gameWindow(row));
    const current = participant && row.status === 'running' ? row.data.rounds[round] : null;
    return { id: row.id, owner: row.owner, status: row.status, mode: row.data.mode, public: row.data.public, size: row.data.size, length: row.data.length,
      players: await Promise.all(members.map(async entry => ({ id: entry.owner, name: (await getPlayer(db, entry.owner))?.name, score: entry.data.score || 0 }))),
      joined: Boolean(participant), lastAnswer: participant?.data.lastAnswer, winner: row.data.winner, round, startsAt: row.status === 'running' ? row.data.started : null, endsAt: row.status === 'running' ? row.data.started + row.data.length * gameWindow(row) : null, current: current ? { question: current.question, options: current.options, ends: row.data.started + (round + 1) * gameWindow(row) } : null };
  })) };
}

export async function islandsView(db, user) {
  const islands = await list(db, 'island', active);
  const visits = user ? await mine(db, 'visit', user.id) : [];
  const invitations = user ? (await mine(db, 'island-invite', user.id)).filter(row => row.status === 'pending') : [];
  const current = visits.find(row => row.status === 'active');
  const visible = [...new Map([...islands.filter(row => row.data.public || row.owner === user?.id || row.id === current?.related), ...(user ? (await mine(db, 'island', user.id)).filter(row => row.status === 'active') : [])].map(row => [row.id, row])).values()];
  const currentIsland = current ? await byId(db, 'island', current.related) : null;
  const visitors = currentIsland ? (await related(db, 'visit', currentIsland.id)).filter(row => row.status === 'active' && (row.owner === user?.id || Date.now() - Date.parse(row.updated) < 90_000)) : [];
  return { islands: visible.map(row => ({ id: row.id, owner: row.owner, name: row.data.name, public: row.data.public, tier: row.data.tier, capacity: row.data.capacity })), current: currentIsland, invitations,
    visitors: await Promise.all(visitors.map(async row => { const player = await getPlayer(db, row.owner); return { id: row.owner, name: player.name }; })) };
}

async function joinIsland(db, user, island, invited = false, byCode = false) {
  assert(island.status === 'active' && (island.owner === user.id || island.data.public || invited || byCode), 'This island is private. An invite or room code is required.');
  const people = await related(db, 'visit', island.id);
  const current = people.find(row => row.owner === user.id);
  assert(!current || current.status !== 'kicked', 'The island owner removed you from this room.', 403);
  assert(current?.status === 'active' || people.filter(row => row.status === 'active' && Date.parse(row.updated) > Date.now() - 90_000).length < island.data.capacity, 'This island is at capacity.');
  for (const row of (await mine(db, 'visit', user.id)).filter(entry => entry.status === 'active' && entry.id !== current?.id)) await update(db, row, { status: 'left' });
  if (current) await update(db, current, { status: 'active' });
  else await put(db, 'visit', user.id, {}, 'active', island.id);
  return { message: `Entered ${island.data.name}.`, signal: { island: island.id } };
}
const coordinate = value => { const numeric = Number(value); assert(Number.isFinite(numeric) && Math.abs(numeric) <= 80, 'Placement is outside your island.'); return Math.round(numeric * 10) / 10; };

export const worldActions = {
  ...hackerActions,
  async 'reward.claim'(db, user, body) {
    const type = oneOf(body.type, ['daily', 'hourly', 'achievement', 'mission']);
    let id = `${type}:${period(type)}`;
    let amounts;
    let label;
    if (type === 'daily' || type === 'hourly') {
      const config = await configuration(db);
      amounts = type === 'daily' ? { coins: config.dailyCoins ?? 75, gems: config.dailyGems ?? 2, xp: config.dailyXp ?? 15 } : { coins: randomInt(100, 1001), xp: config.hourlyXp ?? 5 };
      label = type === 'daily' ? 'Daily reward' : 'Hourly reward';
    } else if (type === 'achievement') {
      const entry = assert(achievements.find(row => row[0] === body.id), 'Unknown achievement.');
      assert((user.player.stats[entry[3]] || 0) >= entry[4], 'Keep playing to complete this achievement.');
      id = `achievement:${entry[0]}`;
      amounts = { coins: entry[5], xp: 15 }; label = entry[1];
    } else {
      const index = num(body.id, 0, missions.length - 1);
      const entry = assert(missions[index], 'Unknown mission.');
      const stats = user.player.stats[entry[0]];
      assert(stats?.period === period(entry[0]) && (stats[entry[2]] || 0) >= entry[3], 'Mission is not complete yet.');
      id = `mission:${index}:${period(entry[0])}`;
      amounts = { coins: entry[4], xp: 10 }; label = entry[1];
    }
    const key = `claim:${user.id}:${id}`;
    assert(!(await byId(db, 'reward', key)), 'You already claimed this reward.');
    await put(db, 'reward', user.id, { id, ...amounts }, 'claimed', '', key);
    await award(db, user.id, label, amounts);
    return { message: `${label} claimed!`, reward: amounts };
  },
  async 'fish.cast'(db, user, body) {
    const location = oneOf(body.location, Object.keys(locations));
    const rod = user.player.settings.rod || 1;
    assert(fishLevel(user.player.stats.fishXp) >= locations[location].level, 'Raise your fishing level to unlock this spot.');
    const current = (await mine(db, 'cast', user.id, 1))[0];
    assert(!current || Date.parse(current.created) + 1500 < Date.now(), 'Wait a moment before casting again.');
    assert(!current || current.status !== 'waiting' || current.data.closes <= Date.now(), 'There is already a line in the water.');
    const opens = Date.now() + randomInt(2200, 4801);
    const cast = await put(db, 'cast', user.id, { location, opens, closes: opens + 1550 + (rod - 1) * 550 }, 'waiting');
    return { cast };
  },
  async 'fish.reel'(db, user, body) {
    const cast = assert(await byId(db, 'cast', idOf(body.id)), 'Cast the line first.');
    assert(cast.owner === user.id && cast.status === 'waiting', 'This cast is finished.');
    const time = Date.now();
    if (time < cast.data.opens || time > cast.data.closes) { await update(db, cast, { status: 'missed' }); return { message: time < cast.data.opens ? 'Too early! Wait for the bite.' : 'The fish got away.' }; }
    const roll = randomInt(100);
    const [name, rarity, coins] = locations[cast.data.location].fish[roll < 65 ? 0 : roll < 91 ? 1 : 2];
    await changeStock(db, user.id, 'fish', name, 1, { rarity, location: cast.data.location });
    await progress(db, user.id, 'fish');
    await progress(db, user.id, 'fishXp', 15);
    await award(db, user.id, 'Fish caught', { coins, xp: 8 }, { fish: name });
    await update(db, cast, { status: 'caught' });
    return { message: `You caught a ${name}!`, fish: { name, rarity, coins } };
  },
  async 'fish.upgrade'(db, user) {
    const rod = user.player.settings.rod || 1;
    assert(rod < 4 && fishLevel(user.player.stats.fishXp) > rod, 'Reach the next fishing level to upgrade this rod.');
    await balance(db, user.id, 'Fishing rod upgraded', { coins: -rod * 40 });
    await db.update(players).set({ settings: { ...user.player.settings, rod: rod + 1 } }).where(eq(players.id, user.id));
    return { message: 'Rod upgraded. You have more time to reel in.' };
  },
  async 'island.create'(db, user, body) {
    const owned = await mine(db, 'island', user.id);
    const slots = user.player.settings.islandSlots || 1;
    if (owned.length >= slots) {
      assert(slots < 5, 'You have reached the island slot limit.');
      await balance(db, user.id, 'Additional island slot', { gems: -12 });
      await db.update(players).set({ settings: { ...user.player.settings, islandSlots: slots + 1 } }).where(eq(players.id, user.id));
    }
    const island = await put(db, 'island', user.id, { name: str(body.name, 42), public: Boolean(body.public), tier: 1, capacity: 8, objects: [] }, 'active', '', await uniqueCode(db, 'island'));
    return joinIsland(db, user, island);
  },
  async 'island.join'(db, user, body) {
    const island = assert(await byId(db, 'island', str(body.id, 6).toUpperCase()), 'No island matches that room code.', 404);
    return joinIsland(db, user, island, false, Boolean(body.code));
  },
  async 'island.leave'(db, user) {
    const current = (await mine(db, 'visit', user.id)).find(row => row.status === 'active');
    if (current) await update(db, current, { status: 'left' });
    return { message: 'You left the island.', signal: current ? { island: current.related, leave: user.id } : undefined };
  },
  async 'island.heartbeat'(db, user, body) {
    const current = (await mine(db, 'visit', user.id)).find(row => row.status === 'active' && row.related === body.id);
    if (current) await update(db, current, {});
    return {};
  },
  async 'island.invite'(db, user, body) {
    const island = assert(await byId(db, 'island', idOf(body.id)), 'Island not found.');
    const target = assert(await getPlayer(db, idOf(body.target)), 'Player not found.');
    assert(island.owner === user.id && target.id !== user.id && !target.suspended && !(await blocked(db, user.id, target.id)), 'Player is not available.');
    assert(!(await mine(db, 'island-invite', target.id)).some(row => row.status === 'pending' && row.related === island.id), 'This player already has an invite.');
    await put(db, 'island-invite', target.id, { name: island.data.name, host: user.player.name }, 'pending', island.id);
    await notify(db, target.id, `You were invited to ${island.data.name}.`, '/play/islands');
    return { message: 'Island invitation sent.' };
  },
  async 'island.respond'(db, user, body) {
    const invite = assert(await byId(db, 'island-invite', idOf(body.id)), 'Invite not found.');
    assert(invite.owner === user.id && invite.status === 'pending', 'This invitation is not available.');
    await update(db, invite, { status: body.accept ? 'accepted' : 'declined' });
    if (!body.accept) return { message: 'Invitation declined.' };
    return joinIsland(db, user, await byId(db, 'island', invite.related), true);
  },
  async 'island.manage'(db, user, body) {
    const island = assert(await byId(db, 'island', idOf(body.id)), 'Island not found.');
    assert(island.owner === user.id || user.owner, 'Only the island owner can make changes.', 403);
    const mode = oneOf(body.mode, ['upgrade', 'settings', 'place', 'move', 'remove', 'kick']);
    const data = { ...island.data };
    if (mode === 'kick') {
      const entry = (await related(db, 'visit', island.id)).find(row => row.owner === body.target && row.status === 'active');
      assert(entry && entry.owner !== island.owner, 'Visitor not found.');
      await update(db, entry, { status: 'kicked' });
      return { message: 'Visitor removed.', signal: { island: island.id, kick: entry.owner } };
    }
    if (mode === 'upgrade') {
      assert(data.tier < 5, 'This island is fully upgraded.');
      await balance(db, island.owner, 'Island upgraded', { gems: -data.tier * 8 });
      data.tier += 1; data.capacity += 2;
    }
    if (mode === 'settings') { data.public = Boolean(body.public); data.name = str(body.name ?? data.name, 42); }
    if (['place', 'move', 'remove'].includes(mode)) {
      const x = mode === 'remove' ? 0 : coordinate(body.x);
      const z = mode === 'remove' ? 0 : coordinate(body.z);
      const rotation = mode === 'remove' ? 0 : num(body.rotation ?? 0, 0, 359);
      assert(mode === 'remove' || Math.hypot(x, z) <= 16 + (data.tier - 1) * 3, 'Place this prop on land.');
      if (mode === 'place') {
        const model = oneOf(body.model, Object.keys(props));
        assert(data.objects.length < data.tier * 20, 'Upgrade the island to place more props.');
        await balance(db, island.owner, 'Island prop bought', { coins: -props[model].price }, { model });
        data.objects = [...data.objects, { id: uid(), model, x, z, rotation }]; await progress(db, island.owner, 'props');
      } else {
        const item = assert(data.objects.find(entry => entry.id === body.object), 'Object not found.');
        data.objects = mode === 'remove' ? data.objects.filter(entry => entry.id !== item.id) : data.objects.map(entry => entry.id === item.id ? { ...item, x, z, rotation } : entry);
      }
    }
    await update(db, island, { data });
    if (user.owner && island.owner !== user.id) await put(db, 'audit', user.id, { action: `island.${mode}`, target: island.id });
    return { message: 'Island updated.', signal: { island: island.id, radius: 21 + (data.tier - 1) * 3 } };
  },
  async 'island.report'(db, user, body) {
    const island = assert(await byId(db, 'island', idOf(body.id)), 'Island not found.');
    assert((await mine(db, 'visit', user.id)).some(row => row.related === island.id), 'You have not visited this island.');
    assert(!(await mine(db, 'report', user.id)).some(row => row.status === 'open' && row.data.island === island.id), 'You already reported this island.');
    await put(db, 'report', user.id, { island: island.id, reason: str(body.reason, 250) }, 'open', island.owner);
    return { message: 'Island reported.' };
  },
  async 'game.create'(db, user, body) {
    const mode = oneOf(body.mode, modes);
    assert((await mine(db, 'game', user.id)).filter(row => ['lobby', 'running'].includes(row.status)).length < 3, 'Close an existing lobby before creating another.');
    const room = await put(db, 'game', user.id, { mode, public: Boolean(body.public), size: num(body.size ?? 6, 2, 10), length: num(body.length ?? 5, 3, 5), clock: num(body.seconds ?? 10, 5, 20) * 1000 }, 'lobby', '', await uniqueCode(db, 'game'));
    await put(db, 'game-player', user.id, { score: 0 }, 'active', room.id);
    return { message: `${mode} lobby created.`, id: room.id, signal: { game: room.id } };
  },
  async 'game.manage'(db, user, body) {
    const room = assert(await byId(db, 'game', str(body.id, 6).toUpperCase()), 'Game room not found.');
    const mode = oneOf(body.mode, ['join', 'leave', 'start', 'answer', 'finish', 'close', 'kick']);
    const people = (await related(db, 'game-player', room.id)).filter(row => row.status === 'active');
    const member = people.find(row => row.owner === user.id);
    if (mode === 'join') {
      assert(room.status === 'lobby' && people.length < room.data.size && !member, 'This lobby is not accepting players.');
      if (room.owner !== user.id) assert(!(await blocked(db, room.owner, user.id)), 'This lobby is not available.');
      await put(db, 'game-player', user.id, { score: 0 }, 'active', room.id);
      return { message: 'Lobby joined.', signal: { game: room.id } };
    }
    assert(member, 'Join the lobby to continue.', 403);
    if (mode === 'close' || mode === 'kick' || mode === 'start') assert(room.owner === user.id, 'Only the room host can do that.', 403);
    if (mode === 'close') { assert(room.status === 'lobby', 'Only lobbies can be closed.'); await update(db, room, { status: 'closed' }); }
    if (mode === 'leave') {
      assert(room.status !== 'running', 'Finish the current game before leaving.');
      await update(db, member, { status: 'left' });
      if (room.owner === user.id && room.status === 'lobby') await update(db, room, { status: 'closed' });
    }
    if (mode === 'kick') {
      const target = people.find(row => row.owner === body.target && row.owner !== user.id);
      assert(room.status === 'lobby' && target, 'That player cannot be removed.'); await update(db, target, { status: 'removed' });
    }
    if (mode === 'start') {
      assert(room.status === 'lobby' && people.length >= 2, 'At least two players are needed to start.');
      await update(db, room, { status: 'running', data: { ...room.data, rounds: makeRounds(room.data.mode, room.data.length), started: Date.now() + 1500 } });
    }
    if (mode === 'answer') {
      const elapsed = Date.now() - room.data.started;
      const index = Math.floor(elapsed / gameWindow(room));
      const round = room.data.rounds?.[index];
      assert(room.status === 'running' && round && index === body.round && (member.data.lastAnswer ?? -1) < index, 'This round is no longer open.');
      const option = num(body.answer, 0, round.options.length - 1);
      const right = option === round.answer;
      const points = right ? 100 + Math.round((1 - (elapsed % gameWindow(room)) / gameWindow(room)) * 35) : 0;
      await update(db, member, { data: { score: member.data.score + points, lastAnswer: index, played: (member.data.played || 0) + 1 } });
      return { message: right ? `Correct! +${points} points` : 'Not quite. Wait for the next round.', signal: { game: room.id } };
    }
    if (mode === 'finish') {
      assert(room.status === 'running' && Date.now() >= room.data.started + room.data.length * gameWindow(room), 'The game is still underway.');
      const ranked = people.filter(row => row.data.played).sort((left, right) => right.data.score - left.data.score || left.created.localeCompare(right.created));
      const winner = ranked[0]?.data.score > 0 && ranked.length >= 2 ? ranked[0].owner : null;
      await update(db, room, { status: 'finished', data: { ...room.data, winner } });
      for (const row of ranked) {
        await progress(db, row.owner, 'played');
        if (winner === row.owner) await progress(db, row.owner, 'wins');
        await award(db, row.owner, 'Game completed', { coins: winner === row.owner ? 30 : 8, xp: winner === row.owner ? 20 : 8 }, { game: room.data.mode });
      }
    }
    return { message: mode === 'finish' ? 'Results are ready.' : 'Room updated.', signal: { game: room.id } };
  },
  async 'event.save'(db, user, body) {
    needsOwner(user);
    const starts = eventDate(body.starts); const ends = eventDate(body.ends);
    assert(starts < ends, 'The event end must be after its start.');
    const data = { name: str(body.name, 65), description: str(body.description, 450), type: oneOf(body.type, ['Halloween', 'Christmas', 'Summer', 'Seasonal', 'Challenge']), starts, ends, metric: oneOf(body.metric, ['fish', 'opens', 'played', 'props']), goal: num(body.goal, 1, 1000), coins: num(body.coins, 0, 10000), gems: num(body.gems, 0, 1000), blook: str(body.blook, 120, false) };
    if (data.blook) assert((await first(db.select({ rarity: blooks.rarity }).from(blooks).where(eq(blooks.id, data.blook))))?.rarity === 'Exclusive', 'Choose an existing Exclusive Blook.');
    const status = body.active ? 'active' : 'inactive';
    const row = body.id ? assert(await byId(db, 'event', idOf(body.id)), 'Event not found.') : null;
    const event = row ? await update(db, row, { data, status }) : await put(db, 'event', user.id, data, status);
    await put(db, 'audit', user.id, { action: 'event.save', target: event.id });
    return { message: 'Event saved.' };
  },
  async 'event.join'(db, user, body) {
    const event = assert((await activeEvents(db)).find(row => row.id === body.id), 'This event is not active.');
    assert(!(await mine(db, 'event-player', user.id)).some(row => row.related === event.id), 'You have already joined this event.');
    await put(db, 'event-player', user.id, { baseline: user.player.stats[event.data.metric] || 0 }, 'active', event.id);
    await progress(db, user.id, 'events');
    return { message: 'You joined the event.' };
  },
  async 'event.claim'(db, user, body) {
    const event = assert((await activeEvents(db)).find(row => row.id === body.id), 'This event is not active.');
    const entry = assert((await mine(db, 'event-player', user.id)).find(row => row.related === event.id && row.status === 'active'), 'Join the event first or check your claims.');
    const score = (user.player.stats[event.data.metric] || 0) - entry.data.baseline;
    assert(score >= event.data.goal, 'You have not completed this event mission yet.');
    await update(db, entry, { status: 'claimed', data: { ...entry.data, score } });
    await award(db, user.id, event.data.name, { coins: event.data.coins, gems: event.data.gems, xp: 20 });
    if (event.data.blook) {
      const { discover } = await import('./packs.mjs');
      const item = await first(db.select().from(blooks).where(eq(blooks.id, event.data.blook)));
      if (item) await discover(db, user.id, item);
    }
    return { message: 'Event reward claimed!', reward: { coins: event.data.coins, gems: event.data.gems, xp: 20 } };
  },
  async 'owner.player'(db, user, body) {
    needsOwner(user);
    const target = assert(await getPlayer(db, idOf(body.id)), 'Player not found.');
    assert(target.id !== user.id, 'You cannot restrict your own account.');
    const mode = oneOf(body.mode, ['suspend', 'restore', 'mute', 'unmute', 'role']);
    if (mode === 'role') {
      const role = oneOf(body.role, ['player', 'moderator']);
      await db.update(players).set({ settings: { ...target.settings, role } }).where(eq(players.id, target.id));
    } else if (mode === 'suspend' || mode === 'restore') await db.update(players).set({ suspended: mode === 'suspend' }).where(eq(players.id, target.id));
    else await db.update(players).set({ settings: { ...target.settings, muted: mode === 'mute' } }).where(eq(players.id, target.id));
    await put(db, 'audit', user.id, { action: `player.${mode}`, target: target.id });
    return { message: 'Player updated.', signal: mode === 'suspend' ? { kick: target.id } : undefined };
  },
  async 'owner.balance'(db, user, body) {
    needsOwner(user);
    const target = assert(await getPlayer(db, idOf(body.id)), 'Player not found.');
    const reason = str(body.reason, 120);
    const coins = num(body.coins ?? 0, -1_000_000, 1_000_000);
    const gems = num(body.gems ?? 0, -1_000_000, 1_000_000);
    assert(coins !== 0 || gems !== 0, 'Enter a coin or gem adjustment.');
    await balance(db, target.id, `Owner adjustment: ${reason}`, { coins, gems }, { by: user.id, reason });
    await put(db, 'audit', user.id, { action: 'player.balance', target: target.id, reason, coins, gems });
    return { message: `${target.name}: ${coins >= 0 ? '+' : ''}${coins} coins, ${gems >= 0 ? '+' : ''}${gems} gems.` };
  },
  async 'owner.report'(db, user, body) {
    needsOwner(user);
    const report = assert(await byId(db, 'report', idOf(body.id)), 'Report not found.');
    const status = oneOf(body.status, ['resolved', 'dismissed']);
    await update(db, report, { status }); await put(db, 'audit', user.id, { action: `report.${status}`, target: report.id });
    return { message: 'Report updated.' };
  },
  async 'owner.island'(db, user, body) {
    needsOwner(user);
    const island = assert(await byId(db, 'island', idOf(body.id)), 'Island not found.');
    const status = body.enabled ? 'active' : 'disabled';
    await update(db, island, { status });
    if (status === 'disabled') {
      for (const visit of (await related(db, 'visit', island.id)).filter(row => row.status === 'active')) await update(db, visit, { status: 'left' });
    }
    await put(db, 'audit', user.id, { action: `island.${status}`, target: island.id });
    return { message: 'Island status changed.', signal: { island: island.id, close: status === 'disabled' } };
  },
  async 'owner.config'(db, user, body) {
    needsOwner(user);
    const data = { announcement: str(body.announcement, 250, false), tagline: str(body.tagline, 90, false), maintenance: Boolean(body.maintenance), aiEnabled: body.aiEnabled !== false, marketEnabled: body.marketEnabled !== false, chatEnabled: body.chatEnabled !== false,
      aiLimit: num(body.aiLimit ?? 10, 1, 50), aiProvider: oneOf(body.aiProvider ?? 'Gemini', ['Gemini', 'Anthropic']), dailyCoins: num(body.dailyCoins ?? 75, 0, 10000), dailyGems: num(body.dailyGems ?? 2, 0, 10000), dailyXp: num(body.dailyXp ?? 15, 0, 10000), hourlyCoins: num(body.hourlyCoins ?? 25, 0, 10000), hourlyXp: num(body.hourlyXp ?? 5, 0, 10000), filters: str(body.filters, 500, false).toLowerCase().split(',').map(text => text.trim()).filter(Boolean) };
    const previous = await byId(db, 'config', 'platform');
    if (previous) await update(db, previous, { data }); else await put(db, 'config', user.id, data, 'active', '', 'platform');
    await put(db, 'audit', user.id, { action: 'platform.settings' });
    return { message: 'Platform settings updated.' };
  },
  async 'gems.exchange'(db, user, body) {
    const amount = num(body.amount ?? 1, 1, 10000);
    const cost = amount * 1000;
    await balance(db, user.id, 'Gem exchange', { coins: -cost, gems: amount });
    return { message: `Exchanged ${cost} coins for ${amount} gem${amount > 1 ? 's' : ''}.` };
  },
  async 'badge.award'(db, user, body) {
    needsOwner(user);
    const badgeId = str(body.badge, 30);
    const badge = assert(badges.find(b => b.id === badgeId), 'Unknown badge.');
    assert(badgeId !== 'owner', 'The Owner badge is exclusively reserved.', 403);
    const target = assert(await getPlayer(db, idOf(body.player)), 'Player not found.', 404);
    const existing = (await mine(db, 'badge', target.id)).find(row => row.status === 'awarded' && row.data.badge === badgeId);
    assert(!existing, 'This player already has this badge.');
    await put(db, 'badge', target.id, { badge: badgeId }, 'awarded');
    await notify(db, target.id, `You received the ${badge.name} badge!`, '/play/badges');
    return { message: `${badge.name} badge awarded to ${target.name}.` };
  },
  async 'badge.revoke'(db, user, body) {
    needsOwner(user);
    const badgeId = str(body.badge, 30);
    assert(badgeId !== 'owner', 'The Owner badge cannot be revoked.', 403);
    const target = assert(await getPlayer(db, idOf(body.player)), 'Player not found.', 404);
    const existing = assert((await mine(db, 'badge', target.id)).find(row => row.status === 'awarded' && row.data.badge === badgeId), 'This player does not have this badge.');
    await update(db, existing, { status: 'revoked' });
    return { message: 'Badge revoked.' };
  },
  async 'owner.gift'(db, user, body) {
    needsOwner(user);
    const target = assert(await getPlayer(db, idOf(body.target)), 'Recipient not found.');
    assert(!target.suspended, 'This account is suspended.', 403);
    assert(target.id !== user.id, 'You cannot gift to yourself.');
    assert(Array.isArray(body.gifts) && body.gifts.length > 0, 'Select at least one Blook to gift.');
    assert(body.gifts.length <= 50, 'Too many gifts in one request.');
    // Idempotency: a client-supplied key prevents duplicate processing
    const requestKey = `gift:${str(body.key || uid(), 80)}`;
    assert(!(await byId(db, 'gift-request', requestKey)), 'This gift request was already processed.');
    await put(db, 'gift-request', user.id, { key: requestKey }, 'done', '', requestKey);
    const results = [];
    for (const gift of body.gifts) {
      const item = assert(await getBlook(db, idOf(gift.blook)), `Blook not found.`);
      const quantity = num(gift.quantity, 1, 10000);
      // Add to recipient's collection — first copy via discover (tracks
      // first-discovery progress), remaining via direct stock addition.
      await discover(db, target.id, item);
      if (quantity > 1) await changeStock(db, target.id, 'blook', item.id, quantity - 1);
      // Persistent gift history record
      await put(db, 'gift', user.id, { recipient: target.id, recipientName: target.name, blook: item.id, blookName: item.name, rarity: item.rarity, quantity }, 'sent', target.id);
      results.push({ blook: item.name, quantity });
    }
    const summary = results.map(r => `${r.quantity}× ${r.blook}`).join(', ');
    await notify(db, target.id, `You received a gift: ${summary}.`, '/play/collection');
    await put(db, 'audit', user.id, { action: 'owner.gift', target: target.id, gifts: results });
    return { message: `Gift sent to ${target.name}: ${summary}.` };
  },
};

export async function leaderboardView(db, user, requestedScope) {
  const scope = ['global', 'friends', 'weekly', 'monthly', 'seasonal'].includes(requestedScope) ? requestedScope : 'global';
  const friends = scope === 'friends' && user ? (await list(db, 'friend', and(eq(records.status, 'accepted'), or(eq(records.owner, user.id), eq(records.related, user.id))))).flatMap(row => [row.owner, row.related]) : [];
  const rows = await db.select({ id: players.id, name: players.name, xp: players.xp, stats: players.stats }).from(players).where(and(eq(players.suspended, false), sql`coalesce(${players.settings}->>'leaderboards', 'true') <> 'false'`, scope === 'friends' ? inArray(players.id, [...new Set([...friends, user?.id ?? ''])]) : undefined)).orderBy(desc(players.xp)).limit(1000);
  const entries = rows.map(row => ({ id: row.id, name: row.name, level: level(row.xp), stats: ['global', 'friends'].includes(scope) ? { ...row.stats, xp: row.xp, level: level(row.xp), fishLevel: fishLevel(row.stats.fishXp) } : row.stats[scope]?.period === period(scope) ? { ...row.stats[scope], fishLevel: fishLevel(row.stats[scope].fishXp), level: level(row.stats[scope].xp || 0) } : {} }));
  const friendClans = scope === 'friends' && user ? new Set((await Promise.all([...new Set([...friends, user.id])].map(id => mine(db, 'member', id)))).flat().filter(row => row.status === 'active').map(row => row.related)) : new Set();
  const clans = (await list(db, 'clan', active)).filter(row => scope !== 'friends' || friendClans.has(row.id)).map(row => ({ id: row.id, name: row.data.name, level: row.data.tier, stats: { xp: ['global', 'friends'].includes(scope) ? row.data.xp : row.data.scopes?.[scope]?.period === period(scope) ? row.data.scopes[scope].xp : 0 } }));
  return { entries, clans, scope };
}

export async function ownerView(db, user) {
  needsOwner(user);
  const [playerCount, online, recent, packCount, blookCount, trades, bazaar, fishing, games, ai] = await Promise.all([
    counter(db.select({ value: count() }).from(players)), counter(db.select({ value: count() }).from(players).where(gte(players.seen, new Date(Date.now() - 300_000).toISOString()))),
    counter(db.select({ value: count() }).from(players).where(gte(players.created, new Date(Date.now() - 86_400_000).toISOString()))), counter(db.select({ value: count() }).from(packs)), counter(db.select({ value: count() }).from(blooks)),
    ...['trade', 'bazaar', 'cast', 'game', 'ai-use'].map(kind => counter(db.select({ value: count() }).from(records).where(eq(records.kind, kind)))),
  ]);
  return { counts: { Players: playerCount, 'Active now': online, 'New (24h)': recent, Packs: packCount, Blooks: blookCount, Trades: trades, 'Bazaar listings': bazaar, 'Fishing casts': fishing, Games: games, 'AI requests': ai },
    config: await configuration(db), reports: await list(db, 'report'), listings: await list(db, 'market'), events: await list(db, 'event'), audit: await list(db, 'audit', undefined, 30),
    accounts: await db.select().from(players).orderBy(desc(players.created)).limit(100), packs: await db.select().from(packs).orderBy(desc(packs.created)).limit(100), islands: await list(db, 'island'),
    blooks: await db.select().from(blooks).limit(200), transactions: await db.select().from(ledger).orderBy(desc(ledger.id)).limit(50),
    hacker: (await list(db, 'hacker-player', undefined, 5000)).map(row => ({ owner: row.owner, points: row.data.points || 0, credits: row.data.credits || 0, defended: row.data.defended || 0, breached: row.data.breached || 0 })),
    gifts: await list(db, 'gift', undefined, 200) };
}
