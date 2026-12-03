import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Coins, Crown, Gem, LockKeyhole, Package, Search, X } from 'lucide-react';

export const AppContext = createContext({});
export const useApp = () => useContext(AppContext);
export const pathFor = page => page === 'home' ? '/' : `/play/${page}`;
export const format = number => new Intl.NumberFormat().format(number ?? 0);
export const date = input => input ? new Date(input).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
export const time = input => new Date(input).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const art = (id, width = 180) => id ? `/img/${id}.svg` : '/img/mascot.svg';
export const directArt = id => id ? `/img/${id}.png` : '/img/treasure.png';
export const duration = milliseconds => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}h ` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}m ${String(seconds % 60).padStart(2, '0')}s`;
};

const DEFAULT_PACKS = [
  {
    id: 'starter-vault', name: 'Starter Vault Pack', description: 'Classic Lootlet collectibles to begin your collection.', price: 25, approved: true, creator: 'Lootlet',
    blooks: [
      { id: 'mascot', name: 'Lootlet Mascot', rarity: 'Common', chance: 55, sell: 5, art: 'mascot' },
      { id: 'treasure', name: 'Golden Chest', rarity: 'Rare', chance: 30, sell: 15, art: 'treasure' },
      { id: 'crown', name: 'Vault Crown', rarity: 'Legendary', chance: 15, sell: 50, art: 'crown' },
    ],
  },
];

function getStore() {
  const user = JSON.parse(localStorage.getItem('lootlet_user') || 'null');
  if (!user) return null;
  const saved = JSON.parse(localStorage.getItem('lootlet_save') || 'null');
  if (saved && saved.email === user.email) return saved;
  const fresh = {
    id: 'local-1', email: user.email, name: user.name || user.full_name || 'Collector',
    coins: 500, gems: 25, xp: 120, equipped: ['mascot'], settings: { sound: true },
    stats: { opens: 0, rare: 0, complete: 0, fishLevel: 1, fish: 0, wins: 0, played: 0, trades: 0, clans: 0, props: 0, events: 0, created: 1 },
    inventory: { 'starter-vault': 2 }, owned: { mascot: 1 }, favourites: [], claims: [], history: [], packs: DEFAULT_PACKS,
  };
  localStorage.setItem('lootlet_save', JSON.stringify(fresh));
  return fresh;
}

function saveStore(store) {
  if (store) localStorage.setItem('lootlet_save', JSON.stringify(store));
  return store;
}

export async function api(path, options) {
  const body = options?.body ? JSON.parse(options.body) : {};
  const p = getStore();
  if (path === 'me') return { player: p, owner: Boolean(p), unread: 0, clock: Date.now() };
  if (path.startsWith('state')) {
    const view = new URLSearchParams(path.split('?')[1] || '').get('view');
    const packs = p?.packs || DEFAULT_PACKS;
    const groups = packs.map(pack => ({
      pack,
      items: pack.blooks.map(b => ({ ...b, count: p?.owned?.[b.id] || 0, discovered: (p?.owned?.[b.id] || 0) > 0, favourite: (p?.favourites || []).includes(b.id) })),
    }));
    if (view === 'home') return { featured: packs, announcements: [{ id: 'a1', title: 'Welcome to Lootlet!', body: 'Open packs, collect rare Blooks, and climb the leaderboard.', created: Date.now() }], claims: p?.claims || [], events: [{ id: 'ev1', title: 'Winter Collector Rush', description: 'Open packs for bonus XP!', ends: Date.now() + 86400000 * 7 }] };
    if (view === 'market' || view === 'pack-hub') return { packs, myPacks: packs };
    if (view === 'inventory') return { packs: packs.map(pk => ({ ...pk, count: p?.inventory?.[pk.id] || 0 })).filter(pk => pk.count > 0), allPacks: packs };
    if (view === 'collection' || view === 'profile') return { groups, total: groups.reduce((n, g) => n + g.items.length, 0), member: null, history: p?.history || [] };
    if (view === 'achievements' || view === 'rewards') return { claims: p?.claims || [] };
    if (view === 'leaderboard') return { entries: p ? [{ id: p.id, name: p.name, level: 1 + Math.floor(p.xp / 100), stats: p.stats }] : [], clans: [] };
    if (view === 'owner') return { stats: { users: 1, packs: packs.length, opens: p?.stats?.opens || 0 }, pending: [], announcements: [] };
    return { items: [], entries: [], clans: [], messages: [], rooms: [], listings: [], groups, packs, claims: p?.claims || [], history: p?.history || [] };
  }
  if (path === 'action' && p) {
    const { action, ...args } = body;
    if (action === 'pack.buy') {
      const pack = (p.packs || DEFAULT_PACKS).find(pk => pk.id === args.packId);
      if (!pack || p.coins < pack.price) throw new Error('Not enough coins.');
      p.coins -= pack.price;
      p.inventory[pack.id] = (p.inventory[pack.id] || 0) + 1;
      p.history.unshift({ id: Date.now(), reason: `Bought ${pack.name}`, coins: -pack.price, gems: 0, created: Date.now() });
      saveStore(p);
      return { ok: true, message: `Bought ${pack.name}!` };
    }
    if (action === 'pack.open') {
      const pack = (p.packs || DEFAULT_PACKS).find(pk => pk.id === args.packId);
      if (!pack || (p.inventory[pack.id] || 0) < 1) throw new Error('You do not own this pack.');
      p.inventory[pack.id] -= 1;
      const roll = Math.random() * 100;
      let acc = 0, won = pack.blooks[0];
      for (const b of pack.blooks) { acc += Number(b.chance || 10); if (roll <= acc) { won = b; break; } }
      p.owned[won.id] = (p.owned[won.id] || 0) + 1;
      p.xp += 25;
      p.stats.opens = (p.stats.opens || 0) + 1;
      if (['Rare', 'Epic', 'Legendary', 'Mythic', 'Secret', 'Exclusive'].includes(won.rarity)) p.stats.rare = (p.stats.rare || 0) + 1;
      p.history.unshift({ id: Date.now(), reason: `Unboxed ${won.name}`, coins: 0, gems: 0, created: Date.now() });
      saveStore(p);
      return { ok: true, reveal: won, message: `You unlocked ${won.name}!` };
    }
    if (action === 'reward.claim') {
      const key = `${args.type}:${args.id || args.period || 'now'}`;
      if (!p.claims.includes(key)) {
        p.claims.push(key);
        p.coins += 50;
        p.history.unshift({ id: Date.now(), reason: 'Claimed reward', coins: 50, gems: 0, created: Date.now() });
        saveStore(p);
      }
      return { ok: true, message: 'Claimed +50 coins!' };
    }
    if (action === 'blook.equip') {
      p.equipped = args.equipped || [args.id];
      saveStore(p);
      return { ok: true, message: 'Equipment updated!' };
    }
    if (action === 'pack.create') {
      const created = { id: `pack-${Date.now()}`, name: args.name || 'Custom Pack', description: args.description || '', price: Number(args.price || 25), approved: true, creator: p.name, blooks: args.blooks || DEFAULT_PACKS[0].blooks };
      p.packs = [...(p.packs || DEFAULT_PACKS), created];
      p.stats.created = (p.stats.created || 0) + 1;
      saveStore(p);
      return { ok: true, message: `Created ${created.name}!` };
    }
    saveStore(p);
    return { ok: true, message: 'Saved!' };
  }
  return { ok: true };
}

export function Brand({ compact = false }) {
  return <span className="brand"><Crown size={20} />{!compact && <strong>LOOTLET</strong>}</span>;
}

export function Modal({ title, close, children }) {
  return <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={event => { if (event.target === event.currentTarget) close?.(); }}><div className="modal-card"><header className="modal-head"><h2>{title}</h2>{close && <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={18} /></button>}</header>{children}</div></div>;
}

export function ClaimLabel({ done, text = 'Claim' }) {
  return done ? <><Check size={15} /> Claimed</> : text;
}

export function Link({ to, children, onClick, ...props }) {
  const { navigate } = useApp();
  return <a href={pathFor(to)} {...props} onClick={event => { onClick?.(event); if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) { event.preventDefault(); navigate(to); } }}>{children}</a>;
}

export function useData(view, query = '', interval = 0, enabled = true) {
  const { refreshKey, player, sessionLoading } = useApp();
  const key = `${player?.id ?? 'guest'}:${view}:${query}`;
  const keyRef = useRef(key);
  keyRef.current = key;
  const [state, setState] = useState({ key: '', data: null, error: '' });
  const reload = useCallback(async signal => {
    if (!enabled || (sessionLoading && view !== 'home')) return;
    try {
      const value = await api(`state?view=${view}${query ? `&${query}` : ''}`, { signal });
      if (!signal?.aborted && keyRef.current === key) setState({ key, data: value, error: '' });
      return value;
    } catch (error) {
      if (!signal?.aborted && keyRef.current === key) setState(previous => ({ key, data: previous.key === key ? previous.data : null, error: error.message }));
    }
  }, [view, query, enabled, key, sessionLoading]);
  useEffect(() => { const controller = new AbortController(); reload(controller.signal); return () => controller.abort(); }, [reload, refreshKey]);
  useEffect(() => { if (!interval || !enabled) return; const update = setInterval(() => { if (!document.hidden) reload(); }, interval); return () => clearInterval(update); }, [reload, interval, enabled]);
  const current = enabled && state.key === key ? state : { data: null, error: '' };
  return { ...current, loading: enabled && !current.data && !current.error, reload };
}

export function useClock(delay = 1000) {
  const { offset } = useApp();
  const [clock, setClock] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), delay); return () => clearInterval(timer); }, [delay]);
  return clock + (offset || 0);
}

export function useLive() {
  return { connected: true, send: () => {} };
}



