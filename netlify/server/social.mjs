import { and, desc, eq, ilike, inArray, ne, notInArray, or } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { accounts, messages, players, records } from '../../db/schema.ts';
import { channels } from '../../src/rules.js';
import { assert, award, byId, changeStock, first, getBlook, getPlayer, idOf, involved, list, mine, needsOwner, notify, num, oneOf, owned, profiles, progress, put, related, str, update } from './core.mjs';
import { discover } from './packs.mjs';

export const blocked = async (db, left, right) => Boolean((await involved(db, 'block', left)).find(row => row.status === 'active' && [row.owner, row.related].includes(right)));
export const membership = async (db, owner) => (await mine(db, 'member', owner)).find(row => row.status === 'active');
export const roomAccess = async (db, user, room) => {
  const [type, key] = room.split(':');
  if (type === 'global') return channels.includes(key) && room === `global:${key}`;
  if (type === 'bot') return room === `bot:${user.id}`;
  if (type === 'friend') {
    const row = await byId(db, 'friend', key);
    return row?.status === 'accepted' && [row.owner, row.related].includes(user.id) && !(await blocked(db, row.owner, row.related));
  }
  if (type === 'clan') return (await membership(db, user.id))?.related === key;
  if (type === 'island') return (await related(db, 'visit', key)).some(row => row.owner === user.id && row.status === 'active');
  return false;
};

export async function findPlayers(db, user, query) {
  if (!query.trim()) return [];
  const safe = query.replace(/[\\%_]/g, '\\$&');
  const rows = await db.select({ id: players.id, name: players.name, xp: players.xp }).from(players).leftJoin(accounts, eq(accounts.playerId, players.id)).where(and(ne(players.id, user.id), eq(players.suspended, false), or(ilike(players.name, `%${safe}%`), ilike(accounts.email, `%${safe}%`)))).limit(20);
  return rows;
}
export async function chatView(db, user, room) {
  const scope = room || 'global:general';
  assert(await roomAccess(db, user, scope), 'You do not have access to this chat.', 403);
  const [rows, friends, blocks, member, reads] = await Promise.all([
    db.select().from(messages).where(and(eq(messages.room, scope), ne(messages.role, 'removed'))).orderBy(desc(messages.id)).limit(75),
    involved(db, 'friend', user.id), involved(db, 'block', user.id), membership(db, user.id), mine(db, 'read', user.id),
  ]);
  const ignored = new Set(blocks.filter(row => row.status === 'active').map(row => row.owner === user.id ? row.related : row.owner));
  const visible = rows.filter(row => !ignored.has(row.owner)).reverse();
  const accepted = friends.filter(row => !ignored.has(row.owner === user.id ? row.related : row.owner));
  const rooms = [...channels.map(channel => `global:${channel}`), ...accepted.filter(row => row.status === 'accepted').map(row => `friend:${row.id}`), ...(member ? [`clan:${member.related}`] : [])];
  const unread = {};
  const lastMessages = await db.selectDistinctOn([messages.room], { id: messages.id, room: messages.room }).from(messages).where(and(or(...rooms.map(id => eq(messages.room, id))), ne(messages.owner, user.id), ne(messages.role, 'removed'), ignored.size ? notInArray(messages.owner, [...ignored]) : undefined)).orderBy(messages.room, desc(messages.id));
  for (const last of lastMessages) if (last.id > (reads.find(row => row.related === last.room)?.data.last || 0)) unread[last.room] = true;
  const replyIds = [...new Set(visible.map(row => row.replyTo).filter(Boolean))];
  const quoted = replyIds.length ? await db.select({ id: messages.id, owner: messages.owner, body: messages.body }).from(messages).where(inArray(messages.id, replyIds)) : [];
  return { messages: visible, replies: Object.fromEntries(quoted.map(row => [row.id, row])), friends: accepted, blocks: blocks.filter(row => row.owner === user.id && row.status === 'active'), clan: member?.related, canModerate: user.owner || (user.player.settings.role === 'moderator' && scope.startsWith('global:')) || (leader(member) && scope === `clan:${member.related}`),
    people: await profiles(db, [user.id, ...visible.map(row => row.owner), ...quoted.map(row => row.owner), ...accepted.flatMap(row => [row.owner, row.related]), ...ignored]), unread };
}
export async function tradesView(db, owner) {
  const trades = await involved(db, 'trade', owner);
  const itemIds = [...new Set(trades.flatMap(row => [...(row.data.offer ?? []), ...(row.data.ask ?? [])]))];
  return { trades, items: Object.fromEntries((await Promise.all(itemIds.map(id => getBlook(db, id)))).filter(Boolean).map(item => [item.id, item])), people: await profiles(db, trades.flatMap(row => [row.owner, row.related])) };
}
export async function clansView(db, owner) {
  const clans = await list(db, 'clan', eq(records.status, 'active'));
  const member = owner ? await membership(db, owner) : null;
  const requests = owner ? (await mine(db, 'member', owner)).filter(row => ['invited', 'pending'].includes(row.status)) : [];
  const members = member ? (await related(db, 'member', member.related)).filter(row => ['active', 'pending'].includes(row.status)) : [];
  return { clans, member, requests, members, people: await profiles(db, [...members.map(row => row.owner), ...clans.map(row => row.owner)]) };
}

async function requirePlayer(db, user, value) {
  const player = assert(await getPlayer(db, idOf(value)), 'Player not found.', 404);
  assert(player.id !== user.id && !player.suspended && !(await blocked(db, user.id, player.id)), 'This player is not available.');
  return player;
}
const participant = (trade, owner) => trade.owner === owner || trade.related === owner;
const leader = member => ['Leader', 'Co-leader', 'Officer'].includes(member?.data.role);

export const socialActions = {
  async 'friend.request'(db, user, body) {
    const target = await requirePlayer(db, user, body.id);
    const old = (await involved(db, 'friend', user.id)).find(row => ['pending', 'accepted'].includes(row.status) && participant(row, target.id));
    assert(!old, 'A request or friendship already exists.');
    await put(db, 'friend', user.id, {}, 'pending', target.id);
    await notify(db, target.id, `${user.player.name} sent a friend request.`, '/play/chat');
    return { message: 'Friend request sent.' };
  },
  async 'friend.respond'(db, user, body) {
    const row = assert(await byId(db, 'friend', idOf(body.id)), 'Request not found.');
    const status = oneOf(body.status, ['accepted', 'declined', 'removed']);
    assert(status === 'removed' ? participant(row, user.id) && ['accepted', 'pending'].includes(row.status) : row.related === user.id && row.status === 'pending', 'This request cannot be changed.', 403);
    if (status === 'accepted') assert(!(await blocked(db, row.owner, row.related)), 'This player is blocked.');
    await update(db, row, { status });
    return { message: `Friend request ${status}.` };
  },
  async 'chat.block'(db, user, body) {
    const id = idOf(body.id);
    assert(id !== user.id && await getPlayer(db, id), 'Player not found.');
    const row = (await mine(db, 'block', user.id)).find(entry => entry.related === id);
    if (row) await update(db, row, { status: row.status === 'active' ? 'removed' : 'active' });
    else await put(db, 'block', user.id, {}, 'active', id);
    return { message: row?.status === 'active' ? 'Player unblocked.' : 'Player blocked.' };
  },
  async 'chat.send'(db, user, body) {
    const room = str(body.room, 150);
    assert(!room.startsWith('bot:') && await roomAccess(db, user, room), 'You cannot post in this room.', 403);
    assert(!user.player.settings.muted, 'Chat has been restricted for this account.', 403);
    const text = str(body.text, 500);
    const config = await byId(db, 'config', 'platform');
    assert(!(config?.data.filters ?? []).some(word => text.toLowerCase().includes(word)), 'This message contains filtered text.');
    const last = await first(db.select().from(messages).where(eq(messages.owner, user.id)).orderBy(desc(messages.id)).limit(1));
    assert(!last || Date.now() - Date.parse(last.created) >= 1500, 'Wait a moment before sending another message.', 429);
    const replyTo = body.reply ? num(body.reply, 1, 2_147_483_647) : null;
    if (replyTo) {
      const quoted = await first(db.select().from(messages).where(eq(messages.id, replyTo)));
      assert(quoted && quoted.room === room, 'You can only reply to a message in this room.');
    }
    await db.insert(messages).values({ room, owner: user.id, body: text, replyTo });
    if (room.startsWith('friend:')) {
      const row = await byId(db, 'friend', room.split(':')[1]);
      await notify(db, row.owner === user.id ? row.related : row.owner, `${user.player.name} sent a private message.`, '/play/chat');
    }
    if (text.includes('@')) {
      const roster = await db.select({ id: players.id, name: players.name }).from(players).where(eq(players.suspended, false)).limit(2000);
      const lower = text.toLowerCase();
      for (const person of roster) {
        if (person.id === user.id) continue;
        if (lower.includes(`@${person.name.toLowerCase()}`)) await notify(db, person.id, `${user.player.name} mentioned you in chat.`, '/play/chat');
      }
    }
    return { signal: { room } };
  },
  async 'chat.read'(db, user, body) {
    const room = str(body.room, 150);
    assert(await roomAccess(db, user, room), 'You cannot read this room.', 403);
    const message = await first(db.select().from(messages).where(eq(messages.room, room)).orderBy(desc(messages.id)).limit(1));
    const old = (await mine(db, 'read', user.id)).find(row => row.related === room);
    const data = { last: message?.id || 0 };
    if (old) { if (old.data.last !== data.last) await update(db, old, { data }); }
    else await put(db, 'read', user.id, data, '', room);
    return {};
  },
  async 'chat.report'(db, user, body) {
    const id = num(body.id, 1, 2_147_483_647);
    const item = assert(await first(db.select().from(messages).where(eq(messages.id, id))), 'Message not found.');
    assert(item.owner !== user.id && !item.room.startsWith('bot:') && await roomAccess(db, user, item.room), 'You cannot report this message.', 403);
    assert(!(await mine(db, 'report', user.id)).some(row => row.data.message === id), 'You already reported this message.');
    await put(db, 'report', user.id, { reason: str(body.reason, 250, false), message: id, text: item.body, room: item.room }, 'open', item.owner);
    return { message: 'Report sent to moderation.' };
  },
  async 'chat.remove'(db, user, body) {
    const id = num(body.id, 1, 2_147_483_647);
    const item = assert(await first(db.select().from(messages).where(eq(messages.id, id))), 'Message not found.');
    const member = await membership(db, user.id);
    assert(!item.room.startsWith('bot:') && (user.owner || (user.player.settings.role === 'moderator' && item.room.startsWith('global:')) || (leader(member) && item.room === `clan:${member.related}`)), 'You cannot moderate this message.', 403);
    await db.update(messages).set({ role: 'removed' }).where(eq(messages.id, item.id));
    await put(db, 'audit', user.id, { action: 'chat.remove', target: item.id });
    return { message: 'Message removed.', signal: { room: item.room } };
  },
  async 'trade.request'(db, user, body) {
    const target = await requirePlayer(db, user, body.id);
    assert(!(await involved(db, 'trade', user.id)).some(row => participant(row, target.id) && ['pending', 'active'].includes(row.status)), 'There is already an open trade with this player.');
    await put(db, 'trade', user.id, { offer: [], ask: [], confirmed: [] }, 'pending', target.id);
    await notify(db, target.id, `${user.player.name} sent a trade request.`, '/play/trade');
    return { message: 'Trade request sent.' };
  },
  async 'trade.update'(db, user, body) {
    const row = assert(await byId(db, 'trade', idOf(body.id)), 'Trade not found.');
    assert(participant(row, user.id), 'You are not part of this trade.', 403);
    const mode = oneOf(body.mode, ['accept', 'decline', 'cancel', 'offer', 'confirm']);
    if (['decline', 'cancel', 'accept'].includes(mode)) {
      assert(mode === 'cancel' ? ['pending', 'active'].includes(row.status) : row.related === user.id && row.status === 'pending', 'This trade cannot be changed.');
      await update(db, row, { status: { accept: 'active', decline: 'declined', cancel: 'cancelled' }[mode] });
      return { message: mode === 'accept' ? 'Trade accepted. Add your Blooks.' : 'Trade closed.' };
    }
    assert(row.status === 'active' && !(await blocked(db, row.owner, row.related)), 'This trade is not active.');
    const side = row.owner === user.id ? 'offer' : 'ask';
    if (mode === 'offer') {
      assert(Array.isArray(body.items) && body.items.length <= 12, 'Choose up to 12 Blooks.');
      const items = [...new Set(body.items.map(idOf))];
      for (const id of items) assert(await owned(db, user.id, 'blook', id), 'You do not own a selected Blook.');
      await update(db, row, { data: { ...row.data, [side]: items, confirmed: [] } });
      return { message: 'Offer saved. Both players must confirm again.' };
    }
    assert(body.version === row.updated && body.offerVersion === JSON.stringify([row.data.offer, row.data.ask]), 'The offer changed. Review it before confirming.', 409);
    assert(row.data.offer.length && row.data.ask.length, 'Each side must offer at least one Blook.');
    const confirmed = [...new Set([...row.data.confirmed, user.id])];
    if (confirmed.length < 2) { await update(db, row, { data: { ...row.data, confirmed } }); return { message: 'Offer confirmed. Waiting for the other player.' }; }
    for (const [from, to, itemIds] of [[row.owner, row.related, row.data.offer], [row.related, row.owner, row.data.ask]]) {
      for (const id of itemIds) assert(await owned(db, from, 'blook', id), 'An offered Blook is no longer available. Adjust the offer.', 409);
    }
    for (const [from, to, itemIds] of [[row.owner, row.related, row.data.offer], [row.related, row.owner, row.data.ask]]) for (const id of itemIds) {
      await changeStock(db, from, 'blook', id, -1);
      await discover(db, to, await getBlook(db, id));
    }
    for (const owner of [row.owner, row.related]) { await progress(db, owner, 'trades'); await award(db, owner, 'Trade completed', { xp: 5 }); }
    await update(db, row, { status: 'completed', data: { ...row.data, confirmed } });
    await notify(db, row.owner === user.id ? row.related : row.owner, 'Your trade completed.', '/play/trade');
    return { message: 'Trade complete. Blooks were exchanged.' };
  },
  async 'clan.create'(db, user, body) {
    assert(!(await membership(db, user.id)), 'Leave your current clan first.');
    const name = str(body.name, 32);
    const clans = await list(db, 'clan', eq(records.status, 'active'), 1000);
    assert(!clans.some(row => row.data.name.toLowerCase() === name.toLowerCase()), 'That clan name is already taken.');
    const description = str(body.description, 350, false);
    const emblem = oneOf(body.emblem, ['shield', 'crown', 'flame', 'gem']);
    await award(db, user.id, 'Clan created', { gems: -10 });
    const clan = await put(db, 'clan', user.id, { name, description, emblem, capacity: 8, xp: 0, open: Boolean(body.open), tier: 1 }, 'active');
    await put(db, 'member', user.id, { role: 'Leader' }, 'active', clan.id);
    await progress(db, user.id, 'clans');
    return { message: `${name} was founded.` };
  },
  async 'clan.request'(db, user, body) {
    assert(!(await membership(db, user.id)), 'Leave your current clan first.');
    const clan = assert(await byId(db, 'clan', idOf(body.id)), 'Clan not found.');
    assert(clan.status === 'active' && (await related(db, 'member', clan.id)).filter(row => row.status === 'active').length < clan.data.capacity, 'This clan is not taking members.');
    const previous = (await mine(db, 'member', user.id)).find(row => row.related === clan.id && ['invited', 'pending'].includes(row.status));
    assert(!previous, 'A clan request already exists.');
    await put(db, 'member', user.id, { role: 'Member' }, clan.data.open ? 'active' : 'pending', clan.id);
    if (clan.data.open) await progress(db, user.id, 'clans');
    else await notify(db, clan.owner, `${user.player.name} wants to join your clan.`, '/play/clans');
    return { message: clan.data.open ? 'Clan joined.' : 'Membership requested.' };
  },
  async 'clan.invite'(db, user, body) {
    const member = await membership(db, user.id);
    assert(leader(member), 'You cannot invite players.', 403);
    const target = await requirePlayer(db, user, body.id);
    assert(!(await membership(db, target.id)) && !(await mine(db, 'member', target.id)).some(row => row.related === member.related && ['pending', 'invited'].includes(row.status)), 'That player already has a membership or request.');
    await put(db, 'member', target.id, { role: 'Member' }, 'invited', member.related);
    await notify(db, target.id, 'You were invited to join a clan.', '/play/clans');
    return { message: 'Clan invitation sent.' };
  },
  async 'clan.respond'(db, user, body) {
    const row = assert(await byId(db, 'member', idOf(body.id)), 'Membership request not found.');
    const member = await membership(db, user.id);
    assert((row.status === 'invited' && row.owner === user.id) || (row.status === 'pending' && member?.related === row.related && leader(member)), 'You cannot manage this request.', 403);
    const clan = assert(await byId(db, 'clan', row.related), 'Clan not found.');
    if (body.accept) assert(clan.status === 'active' && !(await membership(db, row.owner)) && (await related(db, 'member', clan.id)).filter(entry => entry.status === 'active').length < clan.data.capacity, 'This membership is no longer available.');
    await update(db, row, { status: body.accept ? 'active' : 'declined' });
    if (body.accept) { await progress(db, row.owner, 'clans'); await notify(db, row.owner, `You joined ${clan.data.name}.`, '/play/clans'); }
    return { message: body.accept ? 'Membership accepted.' : 'Membership declined.' };
  },
  async 'clan.manage'(db, user, body) {
    const member = assert(await membership(db, user.id), 'You are not in a clan.');
    const clan = await byId(db, 'clan', member.related);
    const mode = oneOf(body.mode, ['leave', 'upgrade', 'settings', 'role', 'remove', 'mission']);
    if (mode === 'leave') {
      if (member.data.role === 'Leader') {
        const next = (await related(db, 'member', clan.id)).find(row => row.status === 'active' && row.owner !== user.id);
        if (next) { await update(db, next, { data: { role: 'Leader' } }); await update(db, clan, { owner: next.owner }); }
        else await update(db, clan, { status: 'closed' });
      }
      await update(db, member, { status: 'left' });
      return { message: 'You left the clan.' };
    }
    if (mode === 'mission') {
      const milestone = (clan.data.milestones || 0) + 1;
      assert(clan.data.xp >= milestone * 100, 'Your clan has not earned enough XP for the next mission reward.');
      await update(db, clan, { data: { ...clan.data, milestones: milestone } });
      for (const row of (await related(db, 'member', clan.id)).filter(row => row.status === 'active')) await award(db, row.owner, 'Clan mission', { coins: 25 });
      return { message: 'Clan mission reward sent to every member.' };
    }
    assert(['Leader', 'Co-leader'].includes(member.data.role), 'Only clan leadership can make changes.', 403);
    if (mode === 'upgrade') {
      assert(clan.data.capacity < 48, 'This clan is fully upgraded.');
      await award(db, user.id, 'Clan upgrade', { gems: -10 });
      await update(db, clan, { data: { ...clan.data, capacity: clan.data.capacity + 4, tier: clan.data.tier + 1 } });
    } else if (mode === 'settings') await update(db, clan, { data: { ...clan.data, description: str(body.description, 350, false), emblem: oneOf(body.emblem, ['shield', 'crown', 'flame', 'gem']), open: Boolean(body.open) } });
    else {
      const target = assert(await byId(db, 'member', idOf(body.id)), 'Member not found.');
      assert(target.related === clan.id && target.status === 'active' && target.owner !== user.id && target.data.role !== 'Leader' && (member.data.role === 'Leader' || target.data.role !== 'Co-leader'), 'You cannot manage this member.', 403);
      if (mode === 'remove') await update(db, target, { status: 'removed' });
      else { const role = oneOf(body.role, member.data.role === 'Leader' ? ['Co-leader', 'Officer', 'Member'] : ['Officer', 'Member']); await update(db, target, { data: { role } }); }
    }
    return { message: 'Clan updated.' };
  },
};

export const roomCode = () => randomInt(36 ** 6).toString(36).padStart(6, '0').toUpperCase();
