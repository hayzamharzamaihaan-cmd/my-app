import { achievements, channels, fishLevel, level, locations, missions, modes, period, props, quizzes, rarities } from './rules.js';

const USER_KEY = 'lootlet_user';
const SAVE_KEY = 'lootlet_save';

const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

const KNOWN_ART = { treasure: '/img/treasure.png', mascot: '/img/mascot.svg', crown: '/img/crown.svg' };
const artCache = () => read('lootlet_art', {});
export const artUrl = id => artCache()[id] || KNOWN_ART[id] || `/img/${id}.svg`;
export const directArtUrl = id => artCache()[id] || KNOWN_ART[id] || `/img/${id}.png`;

const configDefaults = {
  dailyCoins: 75, dailyGems: 2, dailyXp: 15, hourlyCoins: 25, hourlyXp: 5, aiLimit: 10, aiProvider: 'Gemini',
  marketEnabled: true, chatEnabled: true, aiEnabled: true, maintenance: false, tagline: '', announcement: '', filters: [],
};

const starterPack = () => ({
  id: 'starter-vault', owner: 'Lootlet', name: 'Starter Vault Pack', description: 'Classic Lootlet collectibles to begin your collection.',
  icon: '', background: '', price: 25, status: 'published', eligible: true, revision: 1, created: '2026-12-01T00:00:00.000Z',
  items: [
    { id: 'mascot', pack: 'starter-vault', name: 'Lootlet Mascot', description: 'The friendly face of the vault.', art: 'mascot', rarity: 'Common', rate: 5500, price: 5 },
    { id: 'treasure', pack: 'starter-vault', name: 'Golden Chest', description: 'A chest that never stays shut for long.', art: 'treasure', rarity: 'Rare', rate: 3000, price: 15 },
    { id: 'crown', pack: 'starter-vault', name: 'Vault Crown', description: 'Worn by collectors who keep digging.', art: 'crown', rarity: 'Legendary', rate: 1500, price: 50 },
  ],
});

function blankPlayer(user) {
  return {
    id: 'local-1', email: user.email, name: user.name || user.full_name || 'Collector',
    coins: 500, gems: 25, xp: 120, equipped: ['mascot'],
    settings: { coinsAnimation: true, sound: true, music: false, notifications: true, online: true, leaderboards: true, mobile: false, graphics: 'medium', sensitivity: 5, rod: 1, islandSlots: 1, equippedPack: '' },
    stats: { opens: 0, rare: 0, complete: 0, discovered: 0, fish: 0, fishXp: 0, wins: 0, played: 0, trades: 0, clans: 0, props: 0, events: 0, created: 1 },
    inventory: { 'starter-vault': 2 }, owned: { mascot: 1 }, discovered: { mascot: '2026-12-01T00:00:00.000Z' },
    favourites: [], claims: [], history: [], packs: [starterPack()], records: [], messages: [], fish: {}, reads: {}, config: { ...configDefaults },
    suspended: false, created: now(),
  };
}

function normalize(p) {
  p.settings = { coinsAnimation: true, sound: true, music: false, notifications: true, online: true, leaderboards: true, mobile: false, graphics: 'medium', sensitivity: 5, rod: 1, islandSlots: 1, equippedPack: '', ...(p.settings || {}) };
  p.stats = { opens: 0, rare: 0, complete: 0, discovered: 0, fish: 0, fishXp: 0, wins: 0, played: 0, trades: 0, clans: 0, props: 0, events: 0, created: 1, ...(p.stats || {}) };
  p.equipped = Array.isArray(p.equipped) ? p.equipped : [];
  p.favourites ??= []; p.claims ??= []; p.history ??= []; p.inventory ??= {}; p.owned ??= {};
  p.records ??= []; p.messages ??= []; p.fish ??= {}; p.reads ??= {}; p.discovered ??= {};
  p.config = { ...configDefaults, ...(p.config || {}) };
  p.created ??= now(); p.suspended = Boolean(p.suspended);
  p.packs = (Array.isArray(p.packs) && p.packs.length ? p.packs : [starterPack()]).map(pack => {
    if (pack.id === 'starter-vault' && pack.owner === 'Lootlet') pack.owner = p.id;
    if (Array.isArray(pack.items)) return pack;
    const items = (pack.blooks || []).map(blook => ({
      id: blook.id, pack: pack.id, name: blook.name || 'Unnamed Blook', description: blook.description || '',
      art: blook.art || '', rarity: blook.rarity || 'Common', rate: Math.round(Number(blook.chance ?? 10) * 100), price: Number(blook.sell ?? 0),
    }));
    return { id: pack.id, owner: pack.owner || 'Lootlet', name: pack.name || 'Untitled pack', description: pack.description || '', icon: pack.icon || '', background: pack.background || '', price: Number(pack.price || 25), status: pack.status || 'published', eligible: pack.eligible !== false, revision: pack.revision || 1, created: pack.created || now(), items };
  });
  return p;
}

const allBlooks = p => (p?.packs || []).flatMap(pack => (pack.items || []).map(item => ({ ...item, pack: pack.id })));
const findBlook = (p, id) => allBlooks(p).find(item => item.id === id);
const findPack = (p, id) => (p?.packs || []).find(pack => pack.id === id);
const profile = p => ({ name: p.name, xp: p.xp, seen: now(), art: findBlook(p, p.equipped[0])?.art });
const people = p => (p ? { [p.id]: profile(p) } : {});

const mine = (p, kind, limit = 100) => (p?.records || []).filter(row => row.kind === kind).sort((a, b) => String(b.updated || b.created).localeCompare(String(a.updated || a.created))).slice(0, limit);
const involved = (p, kind) => (p?.records || []).filter(row => row.kind === kind && (row.owner === p.id || row.related === p.id));
const byId = (p, kind, id) => (p?.records || []).find(row => row.kind === kind && row.id === id);

function put(p, kind, data = {}, status = '', related = '', id = uid()) {
  const row = { id, kind, owner: p.id, related, status, data, created: now(), updated: now() };
  p.records.push(row);
  return row;
}
function update(row, patch) { Object.assign(row, patch, { updated: now() }); return row; }
function notify(p, text, link) { put(p, 'notice', { text, link }, 'unread'); }

function progress(p, metric, amount = 1) {
  p.stats[metric] = (p.stats[metric] || 0) + amount;
  for (const scope of ['daily', 'weekly', 'monthly', 'seasonal']) {
    const key = period(scope);
    const existing = p.stats[scope]?.period === key ? p.stats[scope] : { period: key };
    p.stats[scope] = { ...existing, [metric]: (existing[metric] || 0) + amount };
  }
}

function ledger(p, reason, { coins = 0, gems = 0, xp = 0 } = {}, data = {}) {
  p.history.unshift({ id: uid(), reason, coins, gems, xp, data, created: now() });
  p.history = p.history.slice(0, 200);
}

function award(p, reason, amounts = {}, data = {}) {
  p.coins += amounts.coins || 0;
  p.gems += amounts.gems || 0;
  p.xp += amounts.xp || 0;
  ledger(p, reason, amounts, data);
  if (amounts.xp) progress(p, 'xp', amounts.xp);
}

function membership(p) { return mine(p, 'member').find(row => row.status === 'active'); }

function collectionView(p) {
  const owned = p.owned;
  const groups = p.packs.filter(pack => pack.status !== 'deleted' && (pack.owner === p.id || (p.inventory[pack.id] || 0) > 0 || pack.items.some(item => owned[item.id] > 0))).map(pack => ({
    id: pack.id, name: pack.name, icon: pack.icon,
    items: pack.items.map(item => owned[item.id] > 0
      ? { ...item, quantity: owned[item.id], discovered: p.discovered[item.id] || pack.created, favourite: p.favourites.includes(item.id) }
      : { id: item.id, rarity: item.rarity }),
  }));
  const recent = Object.keys(owned).filter(id => owned[id] > 0).map(id => ({ ...findBlook(p, id), quantity: owned[id] })).filter(item => item.id)
    .sort((a, b) => String(p.discovered[b.id] || '').localeCompare(String(p.discovered[a.id] || ''))).slice(0, 4);
  return { groups, recent, total: groups.reduce((sum, pack) => sum + pack.items.length, 0) };
}

function marketListings(p) {
  return mine(p, 'market', 200).filter(row => row.status === 'approved').map(row => {
    const pack = findPack(p, row.related);
    if (!pack || pack.status !== 'published' || !pack.eligible || row.data.revision !== pack.revision) return null;
    return { id: row.id, seller: row.owner, pack, ...row.data };
  }).filter(Boolean);
}

function activeEvents(p) {
  const clock = Date.now();
  return mine(p, 'event', 100).filter(row => row.status === 'active' && Date.parse(row.data.ends) > clock);
}

function clanView(p) {
  const member = membership(p);
  return {
    clans: mine(p, 'clan', 100).filter(row => row.status === 'active'), member,
    requests: mine(p, 'member').filter(row => ['invited', 'pending'].includes(row.status)),
    members: member ? p.records.filter(row => row.kind === 'member' && row.related === member.related && ['active', 'pending'].includes(row.status)) : [],
    people: people(p),
  };
}

function ownerView(p) {
  return {
    counts: {
      Players: 1, 'Active now': 1, 'New (24h)': 1, Packs: p.packs.length, Blooks: allBlooks(p).length,
      Trades: mine(p, 'trade', 500).length, 'Bazaar listings': mine(p, 'bazaar', 500).filter(row => row.status === 'active').length,
      'Fishing casts': mine(p, 'cast', 500).length, Games: mine(p, 'game', 500).length, 'AI requests': mine(p, 'ai-use', 500).length,
    },
    config: p.config, reports: mine(p, 'report'), listings: mine(p, 'market', 200), events: mine(p, 'event', 100), audit: mine(p, 'audit', 30),
    accounts: [{ ...p, created: p.created }], packs: p.packs.map(pack => ({ ...pack, drops: pack.items.map(item => item.id) })),
    islands: mine(p, 'island'), blooks: allBlooks(p), transactions: p.history.slice(0, 50),
  };
}

function state(p, view, search) {
  if (view === 'pack-hub') {
    const edit = search.get('edit');
    return { packs: p ? p.packs : [], editing: edit ? p?.packs.find(pack => pack.id === edit) || null : null, marketRequests: p ? mine(p, 'market') : [] };
  }
  if (view === 'market') return { listings: p ? marketListings(p) : [], people: people(p), requests: p ? mine(p, 'market') : [], history: p ? mine(p, 'pack-sale') : [], paused: false };
  if (view === 'bazaar') {
    const listings = p ? mine(p, 'bazaar', 200).filter(row => row.status === 'active').map(row => ({ ...row, item: findBlook(p, row.related) })).filter(row => row.item) : [];
    return { listings, people: people(p), history: p ? mine(p, 'bazaar-sale') : [], collection: p ? collectionView(p) : null };
  }
  if (view === 'inventory') {
    const units = p ? Object.entries(p.inventory).filter(([, quantity]) => quantity > 0).map(([packId, quantity]) => {
      const pack = findPack(p, packId);
      return pack ? { item: packId, quantity, discovered: pack.created, meta: { name: pack.name, description: pack.description, icon: pack.icon, approved: pack.eligible, pack: pack.id, revision: pack.revision, items: pack.items } } : null;
    }).filter(Boolean) : [];
    return { units, history: p ? p.history.filter(row => String(row.reason).startsWith('Pack')) : [] };
  }
  if (view === 'collection') return p ? collectionView(p) : { groups: [], recent: [], total: 0 };
  if (view === 'trade') {
    const trades = involved(p, 'trade');
    const itemIds = [...new Set(trades.flatMap(row => [...(row.data.offer || []), ...(row.data.ask || [])]))];
    return { trades, items: Object.fromEntries(itemIds.map(id => findBlook(p, id)).filter(Boolean).map(item => [item.id, item])), people: people(p), collection: p ? collectionView(p) : null };
  }
  if (view === 'chat') {
    const member = membership(p);
    const room = search.get('room') || 'global:general';
    return { messages: p ? p.messages.filter(msg => msg.room === room && msg.role !== 'removed').slice(-75) : [], friends: [], blocks: [], clan: member?.related, canModerate: true, people: people(p), unread: {} };
  }
  if (view === 'clans') return p ? clanView(p) : { clans: [], member: null, requests: [], members: [], people: {} };
  if (view === 'islands') {
    const islands = p ? mine(p, 'island').filter(row => row.status === 'active') : [];
    const currentVisit = p ? mine(p, 'visit').find(row => row.status === 'active') : null;
    const current = currentVisit ? byId(p, 'island', currentVisit.related) : null;
    return {
      islands: islands.filter(row => row.data.public || row.owner === p?.id || row.id === current?.related).map(row => ({ id: row.id, owner: row.owner, name: row.data.name, public: row.data.public, tier: row.data.tier, capacity: row.data.capacity })),
      current: current || null, visitors: current ? [{ id: p.id, name: p.name }] : [], invitations: p ? mine(p, 'island-invite').filter(row => row.status === 'pending') : [],
    };
  }
  if (view === 'games') {
    const games = p ? mine(p, 'game', 100).filter(row => ['lobby', 'running'].includes(row.status)) : [];
    return { games: games.map(row => {
      const members = p.records.filter(entry => entry.kind === 'game-player' && entry.related === row.id && entry.status === 'active');
      const participant = members.find(entry => entry.owner === p.id);
      return {
        id: row.id, owner: row.owner, status: row.status, mode: row.data.mode, public: row.data.public, size: row.data.size, length: row.data.length,
        players: members.map(entry => ({ id: entry.owner, name: p.name, score: entry.data.score || 0 })), joined: Boolean(participant),
        lastAnswer: participant?.data.lastAnswer, winner: row.data.winner, round: -1, startsAt: null, endsAt: null, current: null,
      };
    }) };
  }
  if (view === 'fishing') return { fish: p ? Object.entries(p.fish).filter(([, entry]) => entry.quantity > 0).map(([name, entry]) => ({ item: name, quantity: entry.quantity, meta: entry.meta })) : [], cast: p ? mine(p, 'cast', 1)[0] || null : null };
  if (view === 'leaderboard') return {
    entries: p ? [{ id: p.id, name: p.name, level: level(p.xp), stats: { ...p.stats, xp: p.xp, level: level(p.xp), fishLevel: fishLevel(p.stats.fishXp) } }] : [],
    clans: p ? mine(p, 'clan').filter(row => row.status === 'active').map(row => ({ id: row.id, name: row.data.name, level: row.data.tier, stats: { xp: row.data.xp } })) : [],
    scope: search.get('scope') || 'global',
  };
  if (view === 'owner') return p ? ownerView(p) : null;
  if (view === 'profile') {
    const member = membership(p);
    const clan = member && byId(p, 'clan', member.related);
    return { ...(p ? collectionView(p) : { groups: [], recent: [], total: 0 }), history: p?.history || [], member, clan: clan?.data.name };
  }
  if (view === 'events') {
    const events = p ? activeEvents(p) : [];
    return { events, entries: p ? mine(p, 'event-player') : [], rankings: Object.fromEntries(events.map(row => [row.id, p ? [{ name: p.name, score: p.stats[row.data.metric] || 0 }] : []])) };
  }
  if (view === 'players') return { players: [] };
  if (view === 'achievements') return { claims: (p?.claims || []).filter(id => id.startsWith('achievement:')) };
  if (view === 'rewards') return { claims: p?.claims || [], rewards: { daily: p?.config.dailyCoins ?? 75, hourly: p?.config.hourlyCoins ?? 25, gems: p?.config.dailyGems ?? 2 } };
  if (view === 'notifications') return { notices: p ? mine(p, 'notice', 40) : [] };
  if (view === 'home') {
    const member = membership(p);
    return {
      claims: p?.claims || [], notices: p ? mine(p, 'notice', 10) : [], rewards: { daily: p?.config.dailyCoins ?? 75, hourly: p?.config.hourlyCoins ?? 25, gems: p?.config.dailyGems ?? 2 },
      announcement: p?.config.announcement || '', tagline: p?.config.tagline || '', maintenance: Boolean(p?.config.maintenance),
      events: activeEvents(p), featured: p ? marketListings(p).filter(row => row.featured) : [],
      collection: p ? collectionView(p) : { groups: [], recent: [], total: 0 }, trades: involved(p, 'trade').slice(0, 3),
      clan: member ? byId(p, 'clan', member.related)?.name || null : null,
      featuredIslands: p ? mine(p, 'island').filter(row => row.status === 'active' && row.data.public).slice(0, 3).map(row => row.data) : [],
    };
  }
  return { items: [], entries: [], clans: [], messages: [], rooms: [], listings: [], groups: [], packs: [], claims: [], history: [] };
}

export function getPlayer() {
  const user = read(USER_KEY, null);
  if (!user) return null;
  const saved = read(SAVE_KEY, null);
  if (saved && saved.email === user.email) {
    const player = normalize(saved);
    if (player._v !== 2) { player._v = 2; write(SAVE_KEY, player); }
    return player;
  }
  const fresh = normalize(blankPlayer(user));
  fresh._v = 2;
  write(SAVE_KEY, fresh);
  return fresh;
}
const savePlayer = p => { if (p) write(SAVE_KEY, p); return p; };

function packSave(p, body) {
  const current = body.id ? findPack(p, body.id) : null;
  if (body.id && !current) throw new Error('Pack not found.');
  if (current && current.status === 'deleted') throw new Error('Restore this pack before editing.');
  const status = ['draft', 'published', 'unpublished'].includes(body.status) ? body.status : 'draft';
  const id = current?.id || uid();
  const items = (Array.isArray(body.items) ? body.items : []).map(input => ({
    id: input.id || uid(), pack: id, name: String(input.name || '').trim(), description: String(input.description || '').trim(),
    art: input.art || '', rarity: rarities.includes(input.rarity) ? input.rarity : 'Common',
    rate: Math.max(0, Math.round(Number(input.rate) || 0)), price: Math.max(0, Math.round(Number(input.price) || 0)),
  }));
  const total = items.reduce((sum, item) => sum + item.rate, 0);
  if (total > 10_000) throw new Error('Drop rates cannot exceed 100%.');
  if (status === 'published' && total !== 10_000) throw new Error('Published packs must total exactly 100%.');
  if (status === 'published' && (!body.icon || items.some(item => !item.art || !item.name))) throw new Error('Add a pack icon, artwork, and a name for every Blook before publishing.');
  const pack = {
    id, owner: current?.owner || p.id, name: String(body.name || '').trim() || 'Untitled pack', description: String(body.description || '').trim(),
    icon: body.icon || '', background: body.background || '', price: Math.max(1, Math.round(Number(body.price) || 1)),
    status, eligible: Boolean(body.eligible), revision: (current?.revision || 0) + 1, created: current?.created || now(), items,
  };
  if (current) Object.assign(current, pack);
  else { p.packs.push(pack); progress(p, 'created'); }
  return { id: pack.id, message: status === 'published' ? 'Pack published. Nothing was added to the Market.' : 'Pack saved.' };
}

function packManage(p, body) {
  const pack = findPack(p, body.id);
  if (!pack) throw new Error('Pack not found.');
  if (body.mode === 'duplicate') {
    const copy = JSON.parse(JSON.stringify(pack));
    copy.id = uid(); copy.name = `${pack.name.slice(0, 58)} copy`; copy.status = 'draft'; copy.revision = 1; copy.created = now();
    copy.items = pack.items.map(item => ({ ...item, id: uid(), pack: copy.id }));
    p.packs.push(copy); progress(p, 'created');
    return { id: copy.id, message: 'Draft duplicated.' };
  }
  if (body.mode === 'delete') pack.status = 'deleted';
  else if (body.mode === 'restore') pack.status = 'unpublished';
  else if (body.mode === 'unpublish') pack.status = 'unpublished';
  else throw new Error('That action is not available.');
  pack.revision += 1;
  return { message: body.mode === 'delete' ? 'Pack moved to Deleted Packs.' : body.mode === 'restore' ? 'Pack restored as unpublished.' : 'Pack unpublished.' };
}

function packBuy(p, body) {
  const listing = body.listing ? byId(p, 'market', body.listing) : null;
  if (listing && listing.status !== 'approved') throw new Error('This listing is not available.');
  const pack = findPack(p, listing?.related || body.id);
  if (!pack) throw new Error('Pack not found.');
  if (pack.status !== 'published' || (listing ? !pack.eligible || pack.revision !== listing.data.revision : pack.owner !== p.id)) throw new Error('This pack is not currently available.');
  const cost = listing?.data.price ?? pack.price;
  if (p.coins < cost) throw new Error('Not enough coins.');
  p.coins -= cost;
  ledger(p, 'Pack purchased', { coins: -cost }, { pack: pack.name });
  p.inventory[pack.id] = (p.inventory[pack.id] || 0) + 1;
  if (listing) {
    update(listing, { status: listing.data.stock ? 'sold' : 'approved', data: { ...listing.data, sold: (listing.data.sold || 0) + 1 } });
    put(p, 'pack-sale', { pack: pack.name, price: cost, direction: 'Purchased' }, 'complete');
  }
  return { message: 'Pack added to Inventory.' };
}

function packOpen(p, body) {
  const pack = findPack(p, body.id);
  if (!pack || (p.inventory[pack.id] || 0) < 1) throw new Error('You do not own this pack.');
  p.inventory[pack.id] -= 1;
  let roll = Math.random() * 10_000;
  const item = pack.items.find(candidate => (roll -= Number(candidate.rate) || 0) < 0) || pack.items[pack.items.length - 1];
  const fresh = !(p.owned[item.id] > 0);
  p.owned[item.id] = (p.owned[item.id] || 0) + 1;
  if (fresh) { p.discovered[item.id] = now(); progress(p, 'discovered'); if (rarities.indexOf(item.rarity) >= 2) progress(p, 'rare'); }
  progress(p, 'opens');
  award(p, 'Pack opened', { xp: 15 }, { pack: pack.name, blook: item.name });
  if (pack.items.every(candidate => p.owned[candidate.id] > 0) && !p.records.some(row => row.kind === 'completion' && row.related === pack.id)) { put(p, 'completion', {}, '', pack.id); progress(p, 'complete'); }
  return { message: `You discovered ${item.name}!`, item };
}

function marketSubmit(p, body) {
  const pack = findPack(p, body.id);
  if (!pack || pack.owner !== p.id || pack.status !== 'published' || !pack.eligible) throw new Error('Publish your pack and enable marketplace sales first.');
  if (mine(p, 'market').some(row => row.related === pack.id && ['pending', 'approved'].includes(row.status) && row.data.revision === pack.revision)) throw new Error('This listing has already been submitted.');
  put(p, 'market', { price: pack.price, revision: pack.revision, stock: '', featured: false, sold: 0, listedAt: null }, 'pending', pack.id);
  return { message: 'Listing submitted for owner review.' };
}

function marketReview(p, body) {
  const row = byId(p, 'market', body.id);
  if (!row) throw new Error('Listing not found.');
  if (!['approved', 'rejected', 'cancelled'].includes(body.status)) throw new Error('That listing status is not available.');
  if (!['pending', 'approved'].includes(row.status)) throw new Error('Listing was already closed.');
  if (body.status !== 'approved' && row.data.stock) {
    const pack = findPack(p, row.related);
    if (pack) p.inventory[pack.id] = (p.inventory[pack.id] || 0) + 1;
  }
  update(row, { status: body.status, data: { ...row.data, listedAt: row.data.listedAt || now(), featured: Boolean(body.featured), price: body.price ? Math.max(1, Math.round(Number(body.price))) : row.data.price } });
  if (body.status !== 'cancelled') notify(p, `Your pack listing was ${body.status}.`, '/play/market');
  return { message: `Listing ${body.status}.` };
}

function bazaarList(p, body) {
  const item = findBlook(p, body.id);
  if (!item || !(p.owned[item.id] > 0)) throw new Error('You do not own that Blook.');
  const price = Math.max(1, Math.round(Number(body.price) || 1));
  p.owned[item.id] -= 1;
  put(p, 'bazaar', { price }, 'active', item.id);
  return { message: 'Blook listed in the Bazaar.' };
}

function bazaarCancel(p, body) {
  const row = byId(p, 'bazaar', body.id);
  if (!row || row.status !== 'active') throw new Error('This listing cannot be cancelled.');
  p.owned[row.related] = (p.owned[row.related] || 0) + 1;
  update(row, { status: 'cancelled' });
  return { message: 'Listing cancelled. Your Blook is back in your Collection.' };
}

function rewardClaim(p, body) {
  let id; let amounts; let label;
  if (body.type === 'daily' || body.type === 'hourly') {
    id = `${body.type}:${period(body.type)}`;
    amounts = body.type === 'daily' ? { coins: p.config.dailyCoins, gems: p.config.dailyGems, xp: p.config.dailyXp } : { coins: p.config.hourlyCoins, xp: p.config.hourlyXp };
    label = body.type === 'daily' ? 'Daily reward' : 'Hourly reward';
  } else if (body.type === 'achievement') {
    const entry = achievements.find(row => row[0] === body.id);
    if (!entry) throw new Error('Unknown achievement.');
    if ((p.stats[entry[3]] || 0) < entry[4]) throw new Error('Keep playing to complete this achievement.');
    id = `achievement:${entry[0]}`; amounts = { coins: entry[5], xp: 15 }; label = entry[1];
  } else if (body.type === 'mission') {
    const index = Number(body.id);
    const entry = missions[index];
    if (!entry) throw new Error('Unknown mission.');
    const stats = p.stats[entry[0]];
    if (stats?.period !== period(entry[0]) || (stats[entry[2]] || 0) < entry[3]) throw new Error('Mission is not complete yet.');
    id = `mission:${index}:${period(entry[0])}`; amounts = { coins: entry[4], xp: 10 }; label = entry[1];
  } else throw new Error('That reward is not available.');
  if (p.claims.includes(id)) throw new Error('You already claimed this reward.');
  p.claims.push(id);
  award(p, label, amounts);
  return { message: `${label} claimed!`, reward: amounts };
}

function fishCast(p, body) {
  const location = Object.keys(locations).includes(body.location) ? body.location : null;
  if (!location) throw new Error('Choose a fishing location.');
  if (fishLevel(p.stats.fishXp) < locations[location].level) throw new Error('Raise your fishing level to unlock this spot.');
  const current = mine(p, 'cast', 1)[0];
  if (current && current.status === 'waiting' && current.data.closes > Date.now()) throw new Error('There is already a line in the water.');
  const opens = Date.now() + 2200 + Math.floor(Math.random() * 2600);
  const rod = p.settings.rod || 1;
  return { cast: put(p, 'cast', { location, opens, closes: opens + 1550 + (rod - 1) * 550 }, 'waiting') };
}

function islandJoin(p, island) {
  for (const row of mine(p, 'visit').filter(entry => entry.status === 'active' && entry.related !== island.id)) update(row, { status: 'left' });
  put(p, 'visit', {}, 'active', island.id);
}

function islandManage(p, body) {
  const island = byId(p, 'island', body.id);
  if (!island) throw new Error('Island not found.');
  if (body.mode === 'upgrade') {
    if (island.data.tier >= 5) throw new Error('This island is fully upgraded.');
    const cost = island.data.tier * 8;
    if (p.gems < cost) throw new Error('Not enough gems.');
    p.gems -= cost; ledger(p, 'Island upgraded', { gems: -cost });
    island.data.tier += 1; island.data.capacity += 2;
  } else if (body.mode === 'settings') {
    island.data.public = Boolean(body.public);
    island.data.name = String(body.name || island.data.name).trim().slice(0, 42);
  } else if (body.mode === 'kick') {
    throw new Error('There are no other visitors to remove.');
  } else if (['place', 'move', 'remove'].includes(body.mode)) {
    if (body.mode === 'place') {
      const model = Object.keys(props).includes(body.model) ? body.model : null;
      if (!model) throw new Error('Choose a prop to place.');
      if (island.data.objects.length >= island.data.tier * 20) throw new Error('Upgrade the island to place more props.');
      if (p.coins < props[model].price) throw new Error('Not enough coins.');
      p.coins -= props[model].price; ledger(p, 'Island prop bought', { coins: -props[model].price }, { model });
      island.data.objects.push({ id: uid(), model, x: Math.round(Number(body.x) * 10) / 10 || 0, z: Math.round(Number(body.z) * 10) / 10 || 0, rotation: Number(body.rotation) || 0 });
      progress(p, 'props');
    } else {
      const item = island.data.objects.find(entry => entry.id === body.object);
      if (!item) throw new Error('Object not found.');
      if (body.mode === 'remove') island.data.objects = island.data.objects.filter(entry => entry.id !== item.id);
      else Object.assign(item, { x: Math.round(Number(body.x) * 10) / 10 || 0, z: Math.round(Number(body.z) * 10) / 10 || 0, rotation: Number(body.rotation) || 0 });
    }
  } else throw new Error('That island action is not available.');
  update(island, { data: island.data });
  return { message: 'Island updated.' };
}

function gameManage(p, body) {
  const room = byId(p, 'game', String(body.id || '').toUpperCase());
  if (!room) throw new Error('Game room not found.');
  const members = p.records.filter(row => row.kind === 'game-player' && row.related === room.id && row.status === 'active');
  const member = members.find(row => row.owner === p.id);
  if (body.mode === 'join') {
    if (room.status !== 'lobby' || members.length >= room.data.size || member) throw new Error('This lobby is not accepting players.');
    put(p, 'game-player', { score: 0 }, 'active', room.id);
    return { message: 'Lobby joined.' };
  }
  if (!member) throw new Error('Join the lobby to continue.');
  if (body.mode === 'leave') { update(member, { status: 'left' }); if (room.owner === p.id && room.status === 'lobby') update(room, { status: 'closed' }); }
  else if (body.mode === 'close') update(room, { status: 'closed' });
  else if (body.mode === 'start') {
    if (members.length < 2) throw new Error('At least two players are needed to start.');
    update(room, { status: 'running', data: { ...room.data, started: Date.now() + 1500 } });
  } else if (body.mode === 'finish') update(room, { status: 'finished' });
  else throw new Error('That room action is not available.');
  return { message: 'Room updated.' };
}

function chatSend(p, body) {
  const room = String(body.room || '');
  const allowed = room.startsWith('global:') ? channels.includes(room.split(':')[1]) : room.startsWith('clan:') ? membership(p)?.related === room.split(':')[1] : false;
  if (!allowed) throw new Error('You cannot post in this room.');
  const text = String(body.text || '').trim().slice(0, 500);
  if (!text) throw new Error('Write a message first.');
  p.messages.push({ id: p.messages.length + 1, room, owner: p.id, body: text, role: 'player', created: now() });
  return {};
}

function botAsk(p, body) {
  const room = `bot:${p.id}`;
  const text = String(body.text || '').trim().slice(0, 600);
  if (!text) throw new Error('Ask Lootlet Bot a question.');
  p.messages.push({ id: p.messages.length + 1, room, owner: p.id, body: text, role: 'player', created: now() });
  p.messages.push({ id: p.messages.length + 2, room, owner: 'lootlet-bot', role: 'bot', body: 'Lootlet Bot runs on the Netlify AI Gateway, which is not available in this local preview. Everything else in the vault still works.', created: now() });
  return {};
}

const runners = {
  'pack.save': packSave, 'pack.manage': packManage, 'pack.buy': packBuy, 'pack.open': packOpen,
  'pack.equip': (p, body) => { p.settings.equippedPack = body.id || ''; return { message: body.id ? 'Pack equipped.' : 'Pack unequipped.' }; },
  'market.submit': marketSubmit, 'market.review': marketReview,
  'market.resell': (p, body) => {
    const pack = findPack(p, body.id);
    if (!pack || (p.inventory[pack.id] || 0) < 1) throw new Error('You do not own this pack.');
    p.inventory[pack.id] -= 1;
    put(p, 'market', { price: Math.max(1, Math.round(Number(body.price) || pack.price)), revision: pack.revision, stock: pack.id, featured: false, sold: 0, listedAt: null }, 'pending', pack.id);
    return { message: 'Owned pack reserved and submitted for review.' };
  },
  'blook.favorite': (p, body) => {
    const item = findBlook(p, body.id);
    if (!item || !(p.owned[item.id] > 0)) throw new Error('Blook not yet discovered.');
    p.favourites = p.favourites.includes(item.id) ? p.favourites.filter(id => id !== item.id) : [...p.favourites, item.id];
    return { message: 'Favourites updated.' };
  },
  'blook.equip': (p, body) => {
    const id = body.id;
    if (!p.equipped.includes(id)) {
      if (p.equipped.length >= 4) throw new Error('You can equip up to four Blooks.');
      if (!(p.owned[id] > 0)) throw new Error('You do not own this Blook.');
      p.equipped.push(id);
    } else p.equipped = p.equipped.filter(item => item !== id);
    return { message: 'Equipped Blooks updated.' };
  },
  'blook.sell': (p, body) => {
    const item = findBlook(p, body.id);
    const pack = item && findPack(p, item.pack);
    const approved = pack && mine(p, 'market').find(row => row.status === 'approved' && row.related === pack.id && !row.data.stock && row.data.revision === pack.revision);
    if (!pack || !pack.eligible || !approved) throw new Error('Direct selling requires a pack with an approved Market listing. You can still use the Bazaar.');
    if (!(p.owned[item.id] > 0)) throw new Error('You do not own this Blook.');
    p.owned[item.id] -= 1;
    award(p, 'Blook sold', { coins: item.price }, { blook: item.name });
    return { message: `${item.name} sold for ${item.price} coins.` };
  },
  'market.submit': marketSubmit,
  'market.review': marketReview,
  'bazaar.list': bazaarList,
  'bazaar.cancel': bazaarCancel,
  'bazaar.buy': () => { throw new Error('You cannot buy your own listing.'); },
  'reward.claim': rewardClaim,
  'settings.save': (p, body) => {
    p.name = String(body.name || p.name).trim().slice(0, 32) || p.name;
    for (const key of ['coinsAnimation', 'notifications', 'music', 'sound', 'mobile', 'online', 'leaderboards']) p.settings[key] = Boolean(body[key]);
    p.settings.graphics = ['low', 'medium', 'high'].includes(body.graphics) ? body.graphics : p.settings.graphics;
    p.settings.sensitivity = Math.min(10, Math.max(1, Number(body.sensitivity) || p.settings.sensitivity));
    return { message: 'Settings saved.' };
  },
  'notice.read': p => { for (const row of mine(p, 'notice', 40)) row.status = 'read'; return {}; },
  'fish.cast': fishCast,
  'fish.reel': (p, body) => {
    const cast = byId(p, 'cast', body.id);
    if (!cast || cast.status !== 'waiting') throw new Error('This cast is finished.');
    const time = Date.now();
    if (time < cast.data.opens || time > cast.data.closes) {
      update(cast, { status: 'missed' });
      return { message: time < cast.data.opens ? 'Too early! Wait for the bite.' : 'The fish got away.' };
    }
    const roll = Math.random() * 100;
    const [name, rarity, coins] = locations[cast.data.location].fish[roll < 65 ? 0 : roll < 91 ? 1 : 2];
    p.fish[name] = { quantity: (p.fish[name]?.quantity || 0) + 1, meta: { rarity, location: cast.data.location } };
    progress(p, 'fish'); progress(p, 'fishXp', 15);
    award(p, 'Fish caught', { coins, xp: 8 }, { fish: name });
    update(cast, { status: 'caught' });
    return { message: `You caught a ${name}!`, fish: { name, rarity, coins } };
  },
  'fish.upgrade': (p) => {
    const rod = p.settings.rod || 1;
    if (rod >= 4 || fishLevel(p.stats.fishXp) <= rod) throw new Error('Reach the next fishing level to upgrade this rod.');
    const cost = rod * 40;
    if (p.coins < cost) throw new Error('Not enough coins.');
    p.coins -= cost; ledger(p, 'Fishing rod upgraded', { coins: -cost });
    p.settings.rod = rod + 1;
    return { message: 'Rod upgraded. You have more time to reel in.' };
  },
  'island.create': (p, body) => {
    const owned = mine(p, 'island').filter(row => row.status === 'active');
    const slots = p.settings.islandSlots || 1;
    if (owned.length >= slots) {
      if (slots >= 5) throw new Error('You have reached the island slot limit.');
      if (p.gems < 12) throw new Error('Not enough gems.');
      p.gems -= 12; ledger(p, 'Additional island slot', { gems: -12 });
      p.settings.islandSlots = slots + 1;
    }
    const id = Math.random().toString(36).slice(2, 8).toUpperCase();
    const island = put(p, 'island', { name: String(body.name || 'My island').trim().slice(0, 42), public: Boolean(body.public), tier: 1, capacity: 8, objects: [] }, 'active', '', id);
    islandJoin(p, island);
    return { message: `Entered ${island.data.name}.`, id };
  },
  'island.join': (p, body) => {
    const island = byId(p, 'island', String(body.id || '').toUpperCase());
    if (!island) throw new Error('No island matches that room code.');
    if (!(island.owner === p.id || island.data.public || body.code)) throw new Error('This island is private. An invite or room code is required.');
    islandJoin(p, island);
    return { message: `Entered ${island.data.name}.` };
  },
  'island.leave': (p) => {
    const visit = mine(p, 'visit').find(row => row.status === 'active');
    if (visit) update(visit, { status: 'left' });
    return { message: 'You left the island.' };
  },
  'island.heartbeat': (p, body) => {
    const visit = mine(p, 'visit').find(row => row.status === 'active' && row.related === body.id);
    if (visit) update(visit, {});
    return {};
  },
  'island.invite': () => { throw new Error('No other players are available in this preview.'); },
  'island.respond': () => { throw new Error('Invite not found.'); },
  'island.manage': islandManage,
  'island.report': (p, body) => {
    put(p, 'report', { island: body.id, reason: String(body.reason || '').slice(0, 250) }, 'open');
    return { message: 'Island reported.' };
  },
  'game.create': (p, body) => {
    if (!modes.includes(body.mode)) throw new Error('Choose a game mode.');
    const id = Math.random().toString(36).slice(2, 8).toUpperCase();
    put(p, 'game', { mode: body.mode, public: Boolean(body.public), size: Math.min(10, Math.max(2, Number(body.size) || 6)), length: Math.min(5, Math.max(3, Number(body.length) || 5)), clock: Math.min(20, Math.max(5, Number(body.seconds) || 10)) * 1000 }, 'lobby', '', id);
    put(p, 'game-player', { score: 0 }, 'active', id);
    return { message: `${body.mode} lobby created.`, id };
  },
  'game.manage': gameManage,
  'event.save': (p, body) => {
    const data = {
      name: String(body.name || '').slice(0, 65), description: String(body.description || '').slice(0, 450),
      type: ['Halloween', 'Christmas', 'Summer', 'Seasonal', 'Challenge'].includes(body.type) ? body.type : 'Seasonal',
      starts: body.starts, ends: body.ends, metric: ['fish', 'opens', 'played', 'props'].includes(body.metric) ? body.metric : 'fish',
      goal: Math.max(1, Number(body.goal) || 1), coins: Math.max(0, Number(body.coins) || 0), gems: Math.max(0, Number(body.gems) || 0), blook: body.blook || '',
    };
    if (!(Date.parse(data.starts) < Date.parse(data.ends))) throw new Error('The event end must be after its start.');
    const existing = body.id ? byId(p, 'event', body.id) : null;
    if (existing) update(existing, { data, status: body.active ? 'active' : 'inactive' });
    else put(p, 'event', data, body.active ? 'active' : 'inactive');
    put(p, 'audit', { action: 'event.save' });
    return { message: 'Event saved.' };
  },
  'event.join': (p, body) => {
    const event = activeEvents(p).find(row => row.id === body.id);
    if (!event) throw new Error('This event is not active.');
    if (mine(p, 'event-player').some(row => row.related === event.id)) throw new Error('You have already joined this event.');
    put(p, 'event-player', { baseline: p.stats[event.data.metric] || 0 }, 'active', event.id);
    progress(p, 'events');
    return { message: 'You joined the event.' };
  },
  'event.claim': (p, body) => {
    const event = activeEvents(p).find(row => row.id === body.id);
    if (!event) throw new Error('This event is not active.');
    const entry = mine(p, 'event-player').find(row => row.related === event.id && row.status === 'active');
    if (!entry) throw new Error('Join the event first or check your claims.');
    const score = (p.stats[event.data.metric] || 0) - entry.data.baseline;
    if (score < event.data.goal) throw new Error('You have not completed this event mission yet.');
    update(entry, { status: 'claimed', data: { ...entry.data, score } });
    award(p, event.data.name, { coins: event.data.coins, gems: event.data.gems, xp: 20 });
    if (event.data.blook) { const item = findBlook(p, event.data.blook); if (item) { p.owned[item.id] = (p.owned[item.id] || 0) + 1; p.discovered[item.id] ||= now(); } }
    return { message: 'Event reward claimed!', reward: { coins: event.data.coins, gems: event.data.gems, xp: 20 } };
  },
  'owner.config': (p, body) => {
    for (const key of ['dailyCoins', 'dailyGems', 'dailyXp', 'hourlyCoins', 'hourlyXp', 'aiLimit']) if (body[key] !== undefined) p.config[key] = Math.max(0, Number(body[key]) || 0);
    for (const key of ['maintenance', 'marketEnabled', 'chatEnabled', 'aiEnabled']) if (body[key] !== undefined) p.config[key] = Boolean(body[key]);
    if (body.aiProvider) p.config.aiProvider = body.aiProvider;
    if (body.tagline !== undefined) p.config.tagline = String(body.tagline || '').slice(0, 90);
    if (body.announcement !== undefined) p.config.announcement = String(body.announcement || '').slice(0, 250);
    if (body.filters !== undefined) p.config.filters = String(body.filters || '').toLowerCase().split(',').map(text => text.trim()).filter(Boolean);
    put(p, 'audit', { action: 'platform.settings' });
    return { message: 'Platform settings updated.' };
  },
  'owner.player': () => { throw new Error('You cannot restrict your own account.'); },
  'owner.report': (p, body) => {
    const report = byId(p, 'report', body.id);
    if (report) update(report, { status: body.status });
    put(p, 'audit', { action: `report.${body.status}` });
    return { message: 'Report updated.' };
  },
  'owner.island': (p, body) => {
    const island = byId(p, 'island', body.id);
    if (island) update(island, { status: body.enabled ? 'active' : 'disabled' });
    put(p, 'audit', { action: 'island.status' });
    return { message: 'Island status changed.' };
  },
  'clan.create': (p, body) => {
    if (membership(p)) throw new Error('Leave your current clan first.');
    const name = String(body.name || '').trim().slice(0, 32);
    if (!name) throw new Error('Enter a clan name.');
    if (p.gems < 10) throw new Error('You need 10 gems to found a clan.');
    p.gems -= 10; ledger(p, 'Clan created', { gems: -10 });
    const clan = put(p, 'clan', { name, description: String(body.description || '').slice(0, 350), emblem: ['shield', 'crown', 'flame', 'gem'].includes(body.emblem) ? body.emblem : 'shield', capacity: 8, xp: 0, open: Boolean(body.open), tier: 1, milestones: 0 }, 'active');
    put(p, 'member', { role: 'Leader' }, 'active', clan.id);
    progress(p, 'clans');
    return { message: `${name} was founded.` };
  },
  'clan.request': () => { throw new Error('You are already managing your own clan.'); },
  'clan.invite': () => { throw new Error('No other players are available in this preview.'); },
  'clan.respond': () => { throw new Error('Membership request not found.'); },
  'clan.manage': (p, body) => {
    const member = membership(p);
    if (!member) throw new Error('You are not in a clan.');
    const clan = byId(p, 'clan', member.related);
    if (body.mode === 'leave') { update(member, { status: 'left' }); update(clan, { status: 'closed' }); return { message: 'You left the clan.' }; }
    if (body.mode === 'mission') {
      const milestone = (clan.data.milestones || 0) + 1;
      if (clan.data.xp < milestone * 100) throw new Error('Your clan has not earned enough XP for the next mission reward.');
      clan.data.milestones = milestone; update(clan, { data: clan.data });
      award(p, 'Clan mission', { coins: 25 });
      return { message: 'Clan mission reward sent to every member.' };
    }
    if (body.mode === 'upgrade') {
      if (clan.data.capacity >= 48) throw new Error('This clan is fully upgraded.');
      if (p.gems < 10) throw new Error('You need 10 gems to upgrade.');
      p.gems -= 10; ledger(p, 'Clan upgrade', { gems: -10 });
      clan.data.capacity += 4; clan.data.tier += 1;
    } else if (body.mode === 'settings') {
      clan.data.description = String(body.description || '').slice(0, 350);
      clan.data.emblem = ['shield', 'crown', 'flame', 'gem'].includes(body.emblem) ? body.emblem : clan.data.emblem;
      clan.data.open = Boolean(body.open);
    } else throw new Error('You cannot manage this member.');
    update(clan, { data: clan.data });
    return { message: 'Clan updated.' };
  },
  'chat.send': chatSend,
  'chat.read': (p, body) => { p.reads[body.room] = p.messages.length; return {}; },
  'chat.block': () => { throw new Error('Player not found.'); },
  'chat.report': () => { throw new Error('You cannot report this message.'); },
  'chat.remove': (p, body) => { const msg = p.messages.find(row => row.id === body.id); if (msg) msg.role = 'removed'; return { message: 'Message removed.' }; },
  'bot.ask': botAsk,
  'bot.clear': (p) => { p.messages = p.messages.filter(msg => msg.room !== `bot:${p.id}`); return { message: 'Private conversation cleared.' }; },
  'friend.request': () => { throw new Error('No other players are available in this preview.'); },
  'friend.respond': () => { throw new Error('Request not found.'); },
  'trade.request': () => { throw new Error('No other players are available in this preview.'); },
  'trade.update': () => { throw new Error('Trade not found.'); },
};

export async function localApi(path, options = {}) {
  const p = getPlayer();
  if (path === 'me') return { player: p, owner: Boolean(p), unread: p ? mine(p, 'notice', 40).filter(row => row.status === 'unread').length : 0, clock: Date.now() };
  if (path === 'auth/signup' || path === 'auth/login') {
    const body = options.body ? JSON.parse(options.body) : {};
    const email = body.email || 'player@lootlet.app';
    const name = body.name || email.split('@')[0];
    write(USER_KEY, { email, name, confirmedAt: Date.now() });
    return { ok: true, id: 'local-1', name };
  }
  if (path === 'auth/logout') {
    localStorage.removeItem(USER_KEY);
    return { ok: true };
  }
  if (path === 'art') {
    if (!p) throw new Error('Sign in to upload artwork.');
    const file = options.body;
    if (!(file instanceof Blob)) throw new Error('Choose an image to upload.');
    if (file.size > 3 * 1024 * 1024) throw new Error('Images must be under 3 MB.');
    const id = uid();
    const cache = artCache();
    cache[id] = await toDataUrl(file);
    try { write('lootlet_art', cache); } catch { throw new Error('This preview could not store that image. Try a smaller file.'); }
    return { id };
  }
  if (path.startsWith('state')) {
    const search = new URLSearchParams(path.split('?')[1] || '');
    return state(p, search.get('view') || 'home', search);
  }
  if (path === 'players') return { players: [] };
  if (path === 'action') {
    if (!p) throw new Error('Sign in to continue.');
    const body = options.body ? JSON.parse(options.body) : {};
    const run = runners[body.action];
    if (!run) throw new Error('Unknown action.');
    const result = run(p, body);
    savePlayer(p);
    return result;
  }
  return { ok: true };
}

async function toDataUrl(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return canvas.toDataURL('image/webp', 0.82);
  } catch {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('That image could not be read.'));
      reader.readAsDataURL(file);
    });
  }
}
