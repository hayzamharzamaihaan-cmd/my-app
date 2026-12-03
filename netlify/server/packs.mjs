import { and, eq, inArray } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { blooks, packs, players, records } from '../../db/schema.ts';
import { rarities } from '../../src/rules.js';
import { assert, award, balance, byId, changeStock, first, getBlook, getPack, idOf, inventory, list, mine, needsOwner, notify, num, oneOf, owned, profiles, progress, put, str, uid, update } from './core.mjs';

const states = ['draft', 'published', 'unpublished', 'deleted'];
const asset = async (db, owner, value, existing, required, admin) => {
  const id = str(value, 120, required);
  if (!id || id === existing) return id;
  const media = await byId(db, 'art', id);
  assert(media?.status === 'ready' && (admin || media.owner === owner), 'Upload an image using the file picker.');
  return id;
};
export const packData = async (db, pack) => {
  const items = pack.drops.length ? await db.select().from(blooks).where(inArray(blooks.id, pack.drops)) : [];
  return { ...pack, items: pack.drops.map(id => items.find(item => item.id === id)).filter(Boolean) };
};
export const myPacks = async (db, owner) => {
  const rows = await db.select().from(packs).where(eq(packs.owner, owner));
  return Promise.all(rows.map(row => packData(db, row)));
};
const discover = async (db, owner, item) => {
  const alreadyDiscovered = new Set((await inventory(db, owner, 'blook')).map(row => row.item));
  const acquired = await changeStock(db, owner, 'blook', item.id, 1);
  if (!alreadyDiscovered.has(item.id)) {
    await progress(db, owner, 'discovered');
    if (rarities.indexOf(item.rarity) >= 2) await progress(db, owner, 'rare');
    const pack = await getPack(db, item.pack);
    if (pack?.drops.length && pack.drops.every(id => id === item.id || alreadyDiscovered.has(id))) {
      const completed = (await mine(db, 'completion', owner)).some(row => row.related === pack.id);
      if (!completed) { await put(db, 'completion', owner, {}, '', pack.id); await progress(db, owner, 'complete'); }
    }
  }
  return acquired;
};

async function snapshot(db, pack, approved) {
  const current = await packData(db, pack);
  assert(current.items.length && current.items.reduce((sum, item) => sum + item.rate, 0) === 10_000, 'This pack has invalid drop rates.');
  return { pack: current.id, revision: current.revision, name: current.name, icon: current.icon, description: current.description, items: current.items, approved };
}
export const collectionView = async (db, owner) => {
  const inventoryRows = await inventory(db, owner, 'blook');
  const packRows = await inventory(db, owner, 'pack');
  const known = new Map(inventoryRows.map(row => [row.item, row]));
  const items = inventoryRows.length ? await db.select().from(blooks).where(inArray(blooks.id, inventoryRows.map(row => row.item))) : [];
  const originals = [...new Set([...items.map(item => item.pack), ...packRows.filter(row => row.quantity > 0).map(row => row.meta.pack)])];
  const own = await db.select().from(packs).where(eq(packs.owner, owner));
  const originalsRows = originals.length ? await db.select().from(packs).where(inArray(packs.id, originals)) : [];
  const groups = await Promise.all([...new Map([...originalsRows, ...own.filter(pack => pack.status === 'published')].map(pack => [pack.id, pack])).values()].map(async pack => {
    const current = await packData(db, pack);
    const all = [...new Map([...current.items, ...items.filter(item => item.pack === pack.id)].map(item => [item.id, item])).values()];
    return { id: pack.id, name: pack.name, icon: pack.icon, items: all.map(item => {
      const entry = known.get(item.id);
      return entry ? { ...item, quantity: entry.quantity, discovered: entry.discovered, favourite: Boolean(entry.meta.favourite) } : { id: item.id, rarity: item.rarity };
    }) };
  }));
  return { groups, recent: [...inventoryRows].sort((left, right) => right.discovered.localeCompare(left.discovered)).slice(0, 4).map(row => ({ ...items.find(item => item.id === row.item), quantity: row.quantity })), total: groups.reduce((sum, pack) => sum + pack.items.length, 0) };
};
export const marketView = async (db, owner) => {
  const rows = await list(db, 'market', eqRecordStatus('approved'));
  const listings = (await Promise.all(rows.map(async row => {
    const pack = await getPack(db, row.related);
    if (pack?.status !== 'published' || !pack.eligible || row.data.revision !== pack.revision) return null;
    return { id: row.id, seller: row.owner, pack: await packData(db, pack), ...row.data };
  }))).filter(Boolean);
  return { listings, people: await profiles(db, listings.flatMap(row => [row.seller, row.pack.owner])), requests: owner ? await mine(db, 'market', owner) : [], history: owner ? await mine(db, 'pack-sale', owner) : [] };
};
const eqRecordStatus = status => eq(records.status, status);

export const bazaarView = async (db, owner) => {
  const rows = await list(db, 'bazaar', eqRecordStatus('active'));
  const listings = await Promise.all(rows.map(async row => ({ ...row, item: await getBlook(db, row.related) })));
  return { listings, people: await profiles(db, rows.map(row => row.owner)), history: owner ? await mine(db, 'bazaar-sale', owner) : [] };
};

export const packActions = {
  async 'pack.save'(db, user, body) {
    const current = body.id ? assert(await getPack(db, idOf(body.id)), 'Pack not found.', 404) : null;
    assert(!current || current.owner === user.id || user.owner, 'This is not your pack.', 403);
    assert(!current || current.status !== 'deleted', 'Restore this pack before editing.');
    const owner = current?.owner ?? user.id;
    const status = oneOf(body.status ?? 'draft', states.slice(0, 3));
    const published = status === 'published';
    const id = current?.id ?? uid();
    const values = { name: str(body.name, 65), description: str(body.description, 700, false), status, eligible: Boolean(body.eligible),
      price: num(body.price, 1, 50_000), icon: await asset(db, owner, body.icon, current?.icon, published, user.owner),
      background: await asset(db, owner, body.background, current?.background, false, user.owner) };
    assert(Array.isArray(body.items) && body.items.length <= 40, 'Packs support up to 40 Blooks.');
    const existing = current ? await db.select().from(blooks).where(eq(blooks.pack, id)) : [];
    const items = [];
    for (const input of body.items) {
      const previous = input.id ? existing.find(item => item.id === input.id) : null;
      assert(!input.id || (previous && !items.some(item => item.id === input.id)), 'Blook does not belong to this pack.');
      items.push({ id: previous?.id ?? uid(), pack: id, name: str(input.name, 60, published), description: str(input.description, 450, false),
        art: await asset(db, owner, input.art, previous?.art, published, user.owner), rarity: oneOf(input.rarity, rarities), rate: num(input.rate, published ? 1 : 0, 10_000), price: num(input.price, 0, 100_000) });
    }
    const total = items.reduce((sum, item) => sum + item.rate, 0);
    assert(total <= 10_000 && (!published || total === 10_000), 'Published packs must total exactly 100% and have no zero-rate Blooks.');
    const data = { ...values, drops: items.map(item => item.id), revision: (current?.revision || 0) + 1 };
    if (current) await db.update(packs).set(data).where(eq(packs.id, id));
    else { await db.insert(packs).values({ id, owner, ...data }); await progress(db, owner, 'created'); }
    for (const item of items) await db.insert(blooks).values(item).onConflictDoUpdate({ target: blooks.id, set: item });
    if (user.owner && owner !== user.id) await put(db, 'audit', user.id, { action: 'pack.edit', target: id });
    return { id, message: published ? 'Pack published. Nothing was added to the Market.' : 'Pack saved.' };
  },
  async 'pack.manage'(db, user, body) {
    const current = assert(await getPack(db, idOf(body.id)), 'Pack not found.', 404);
    assert(current.owner === user.id || user.owner, 'This is not your pack.', 403);
    const action = oneOf(body.mode, ['delete', 'restore', 'unpublish', 'duplicate']);
    if (action === 'duplicate') {
      const { items, ...source } = await packData(db, current);
      const id = uid();
      const copies = items.map(item => ({ ...item, id: uid(), pack: id }));
      await db.insert(packs).values({ ...source, id, owner: user.id, created: undefined, name: `${source.name.slice(0, 58)} copy`, status: 'draft', revision: 1, drops: copies.map(item => item.id) });
      if (copies.length) await db.insert(blooks).values(copies);
      await progress(db, user.id, 'created');
      return { id, message: 'Draft duplicated.' };
    }
    assert(action === 'restore' ? current.status === 'deleted' : current.status !== 'deleted', 'This action is not available.');
    await db.update(packs).set({ status: action === 'delete' ? 'deleted' : 'unpublished', revision: current.revision + 1 }).where(eq(packs.id, current.id));
    if (user.owner) await put(db, 'audit', user.id, { action: `pack.${action}`, target: current.id });
    return { message: action === 'delete' ? 'Pack moved to Deleted Packs.' : action === 'restore' ? 'Pack restored as unpublished.' : 'Pack unpublished.' };
  },
  async 'market.submit'(db, user, body) {
    const pack = assert(await getPack(db, idOf(body.id)), 'Pack not found.');
    assert(pack.owner === user.id && pack.status === 'published' && pack.eligible, 'Publish your pack and enable marketplace sales first.');
    const units = body.stock ? assert(await owned(db, user.id, 'pack', idOf(body.stock)), 'You do not own this pack.') : null;
    if (units) assert(units.meta.pack === pack.id && units.meta.revision === pack.revision && units.meta.approved, 'This version is not eligible for resale.');
    const current = (await list(db, 'market', and(eq(records.owner, user.id), eq(records.related, pack.id)))).find(row => ['pending', 'approved'].includes(row.status) && row.data.revision === pack.revision && row.data.stock === (units?.item ?? ''));
    assert(!current, 'This listing has already been submitted.');
    if (units) await changeStock(db, user.id, 'pack', units.item, -1);
    await put(db, 'market', user.id, { price: units ? num(body.price, 1, 1_000_000) : pack.price, revision: pack.revision, stock: units?.item ?? '', snapshot: units?.meta, featured: false, sold: 0 }, 'pending', pack.id);
    return { message: 'Listing submitted for owner review.' };
  },
  async 'market.resell'(db, user, body) {
    const units = assert(await owned(db, user.id, 'pack', idOf(body.id)), 'You do not own this pack.');
    const pack = await getPack(db, units.meta.pack);
    assert(pack?.status === 'published' && pack.eligible && units.meta.approved && units.meta.revision === pack.revision, 'This pack version is not eligible for resale.');
    const price = num(body.price, 1, 1_000_000);
    await changeStock(db, user.id, 'pack', units.item, -1);
    await put(db, 'market', user.id, { price, revision: pack.revision, stock: units.item, snapshot: units.meta, featured: false, sold: 0 }, 'pending', pack.id);
    return { message: 'Owned pack reserved and submitted for review.' };
  },
  async 'market.review'(db, user, body) {
    const row = assert(await byId(db, 'market', idOf(body.id)), 'Listing not found.');
    const status = oneOf(body.status, ['approved', 'rejected', 'cancelled']);
    if (status === 'cancelled') assert(row.owner === user.id || user.owner, 'You cannot cancel this listing.', 403);
    else needsOwner(user);
    assert(['pending', 'approved'].includes(row.status), 'Listing was already closed.');
    const pack = await getPack(db, row.related);
    if (status === 'approved') assert(pack?.eligible && pack.status === 'published' && pack.revision === row.data.revision, 'The current pack must be published and opt in.');
    if (status !== 'approved' && row.data.stock) await changeStock(db, row.owner, 'pack', row.data.stock, 1, row.data.snapshot);
    await update(db, row, { status, data: { ...row.data, listedAt: row.data.listedAt ?? new Date().toISOString(), featured: Boolean(body.featured), price: user.owner && body.price ? num(body.price, 1, 1_000_000) : row.data.price } });
    if (user.owner) await put(db, 'audit', user.id, { action: `market.${status}`, target: row.id });
    await notify(db, row.owner, `Your pack listing was ${status}.`, '/play/market');
    return { message: `Listing ${status}.` };
  },
  async 'pack.buy'(db, user, body) {
    const listing = body.listing ? assert(await byId(db, 'market', idOf(body.listing)), 'Listing not found.') : null;
    assert(!listing || listing.status === 'approved', 'This listing is not available.');
    const pack = assert(await getPack(db, listing?.related ?? idOf(body.id)), 'Pack not found.');
    assert(pack.status === 'published' && (listing ? pack.eligible && pack.revision === listing.data.revision : pack.owner === user.id), 'This pack is not currently available.');
    assert(!listing?.data.stock || listing.owner !== user.id, 'You cannot buy your own resale listing.');
    const cost = listing?.data.price ?? pack.price;
    const meta = listing?.data.snapshot ?? await snapshot(db, pack, Boolean(listing));
    await balance(db, user.id, 'Pack purchased', { coins: -cost }, { pack: pack.name });
    await changeStock(db, user.id, 'pack', `${pack.id}:${pack.revision}:${meta.approved ? 'market' : 'personal'}`, 1, meta);
    if (listing) {
      if (listing.data.stock) { await balance(db, listing.owner, 'Pack sold', { coins: cost }, { pack: pack.name }); await put(db, 'pack-sale', listing.owner, { pack: pack.name, price: cost, direction: 'Sold' }); }
      await put(db, 'pack-sale', user.id, { pack: pack.name, price: cost, direction: 'Purchased' });
      await update(db, listing, { status: listing.data.stock ? 'sold' : 'approved', data: { ...listing.data, sold: listing.data.sold + 1 } });
    }
    return { message: 'Pack added to Inventory.' };
  },
  async 'pack.open'(db, user, body) {
    const entry = assert(await owned(db, user.id, 'pack', idOf(body.id)), 'You do not own this pack.');
    const items = entry.meta.items;
    let roll = randomInt(10_000);
    const item = assert(items.find(candidate => (roll -= candidate.rate) < 0), 'This pack could not be opened.');
    await changeStock(db, user.id, 'pack', entry.item, -1);
    await discover(db, user.id, item);
    await progress(db, user.id, 'opens');
    await award(db, user.id, 'Pack opened', { xp: 15 }, { pack: entry.meta.name, blook: item.name });
    return { message: `You discovered ${item.name}!`, item };
  },
  async 'pack.equip'(db, user, body) {
    const entry = body.id ? assert(await owned(db, user.id, 'pack', idOf(body.id)), 'You do not own that pack.') : null;
    await db.update(players).set({ settings: { ...user.player.settings, equippedPack: entry?.item ?? '' } }).where(eq(players.id, user.id));
    return { message: entry ? 'Pack equipped.' : 'Pack unequipped.' };
  },
  async 'blook.favorite'(db, user, body) {
    const row = assert((await inventory(db, user.id, 'blook')).find(item => item.item === idOf(body.id)), 'Blook not yet discovered.');
    await changeStock(db, user.id, 'blook', row.item, 0, { ...row.meta, favourite: !row.meta.favourite });
    return { message: row.meta.favourite ? 'Removed from favourites.' : 'Added to favourites.' };
  },
  async 'blook.equip'(db, user, body) {
    const id = idOf(body.id);
    const equipped = user.player.equipped;
    if (!equipped.includes(id)) { assert(equipped.length < 4, 'You can equip up to four Blooks.'); assert(await owned(db, user.id, 'blook', id), 'You do not own this Blook.'); }
    await db.update(players).set({ equipped: equipped.includes(id) ? equipped.filter(item => item !== id) : [...equipped, id] }).where(eq(players.id, user.id));
    return { message: 'Equipped Blooks updated.' };
  },
  async 'blook.sell'(db, user, body) {
    const item = assert(await getBlook(db, idOf(body.id)), 'Blook not found.');
    const pack = await getPack(db, item.pack);
    const approved = (await list(db, 'market', and(eq(records.related, pack.id), eqRecordStatus('approved')))).find(row => !row.data.stock && row.data.revision === pack.revision);
    assert(pack.status === 'published' && pack.eligible && approved && pack.drops.includes(item.id), 'Direct selling requires a pack version with an approved Market listing. You can still use the Bazaar.');
    const current = await packData(db, pack);
    const ceiling = Math.min(pack.price, approved.data.price);
    assert(item.price > 0 && current.items.reduce((sum, blook) => sum + blook.rate * blook.price, 0) <= ceiling * 10_000 && current.items.every(blook => blook.price <= ceiling), 'This pack’s direct sell prices are not eligible. No individual sell value may exceed the pack price.');
    await changeStock(db, user.id, 'blook', item.id, -1);
    await balance(db, user.id, 'Blook sold', { coins: item.price }, { blook: item.name });
    return { message: `${item.name} sold for ${item.price} coins.` };
  },
  async 'bazaar.list'(db, user, body) {
    const item = assert(await getBlook(db, idOf(body.id)), 'Blook not found.');
    const price = num(body.price, 1, 1_000_000);
    await changeStock(db, user.id, 'blook', item.id, -1);
    await put(db, 'bazaar', user.id, { price }, 'active', item.id);
    return { message: 'Blook listed in the Bazaar.' };
  },
  async 'bazaar.cancel'(db, user, body) {
    const row = assert(await byId(db, 'bazaar', idOf(body.id)), 'Listing not found.');
    assert(row.owner === user.id && row.status === 'active', 'This listing cannot be cancelled.', 403);
    await changeStock(db, user.id, 'blook', row.related, 1);
    await update(db, row, { status: 'cancelled' });
    return { message: 'Listing cancelled. Your Blook is back in your Collection.' };
  },
  async 'bazaar.buy'(db, user, body) {
    const row = assert(await byId(db, 'bazaar', idOf(body.id)), 'Listing not found.');
    assert(row.status === 'active' && row.owner !== user.id, 'This listing is not available.');
    const item = await getBlook(db, row.related);
    const { price } = row.data;
    await balance(db, user.id, 'Bazaar purchase', { coins: -price }, { blook: item.name });
    await balance(db, row.owner, 'Bazaar sale', { coins: price }, { blook: item.name });
    await discover(db, user.id, item);
    await update(db, row, { status: 'sold' });
    await put(db, 'bazaar-sale', user.id, { name: item.name, price, direction: 'Purchased' });
    await put(db, 'bazaar-sale', row.owner, { name: item.name, price, direction: 'Sold' });
    await notify(db, row.owner, `${item.name} sold for ${price} coins.`, '/play/bazaar');
    return { message: `${item.name} added to your Collection.` };
  },
};

export { discover };
