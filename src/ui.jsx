
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Coins, Crown, Gem, LockKeyhole, Package, Search, X } from 'lucide-react';
import { localApi } from './local-api.js';

const KNOWN_ART = { treasure: '/img/treasure.png', mascot: '/img/mascot.svg', crown: '/img/crown.svg' };
export const artUrl = id => id ? (KNOWN_ART[id] || `/api/art/${id}`) : '/img/mascot.svg';
export const directArtUrl = id => id ? (KNOWN_ART[id] || `/api/art/${id}`) : '/img/treasure.png';

let apiMode = null; // null = unchecked, 'local' = localApi fallback, 'remote' = real API

async function ensureApiMode() {
  if (apiMode !== null) return apiMode;
  try {
    const res = await fetch('/api/health', { credentials: 'same-origin' });
    apiMode = (res.ok && res.headers.get('content-type')?.includes('application/json')) ? 'remote' : 'local';
  } catch { apiMode = 'local'; }
  return apiMode;
}

export const AppContext = createContext({});
export const useApp = () => useContext(AppContext);
export const pathFor = page => page === 'home' ? '/' : `/play/${page}`;
export const format = number => new Intl.NumberFormat().format(number ?? 0);
export const date = input => input ? new Date(input).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
export const time = input => new Date(input).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const art = (id, width = 180) => id ? artUrl(id) : '/img/mascot.svg';
export const directArt = id => id ? directArtUrl(id) : '/img/treasure.png';
export const duration = milliseconds => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}h ` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}m ${String(seconds % 60).padStart(2, '0')}s`;
};

export async function api(path, options = {}) {
  if (await ensureApiMode() === 'local') return localApi(path, options);
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers: { ...(options.headers || {}) },
    credentials: 'same-origin',
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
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

export function useLive({ enabled = true, watch, receive } = {}) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const receiveRef = useRef(receive);
  receiveRef.current = receive;
  const watchRef = useRef(watch);
  watchRef.current = watch;
  const [localMode, setLocalMode] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    ensureApiMode().then(mode => { if (mode === 'local') setLocalMode(true); });
    if (apiMode === 'local') { setLocalMode(true); return; }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
    wsRef.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
    ws.onmessage = event => {
      try { receiveRef.current?.(JSON.parse(event.data)); } catch { /* ignore */ }
    };
    return () => { ws.close(); wsRef.current = null; setConnected(false); };
  }, [enabled]);

  useEffect(() => {
    if (wsRef.current && connected && watchRef.current) {
      try { wsRef.current.send(JSON.stringify(watchRef.current)); } catch { /* ignore */ }
    }
  }, [connected, watch]);

  const send = useCallback(data => {
    if (localMode) return;
    try { wsRef.current?.send(JSON.stringify(data)); } catch { /* ignore */ }
  }, [localMode]);

  if (localMode) return { connected: true, send };
  return { connected, send };
}
export function PageTitle({ icon: Icon, eyebrow = 'THE COLLECTOR’S VAULT', title, description, action }) {
  return <div className="page-heading"><div>{Icon && <div className="eyebrow"><Icon size={15} />{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{action && <div>{action}</div>}</div>;
}

export function Panel({ title, icon: Icon, action, children, className = '' }) {
  return <section className={`panel ${className}`}>{title && <header className="panel-head"><h2>{Icon && <Icon size={19} />}{title}</h2>{action}</header>}{children}</section>;
}

export function TextLink({ to, children = 'View all' }) { return <Link to={to} className="text-link">{children}<ChevronRight size={15} /></Link>; }
export function Empty({ icon: Icon = Package, title, description, children, compact = false }) {
  return <div className={`empty ${compact ? 'compact' : ''}`}><div className="empty-icon"><Icon size={compact ? 21 : 29} strokeWidth={1.7} /></div><strong>{title}</strong>{description && <p>{description}</p>}{children}</div>;
}
export function Status({ value }) { return <span className={`pill status-${String(value).toLowerCase()}`}>{value}</span>; }
export function Rarity({ value }) { return <span className={`pill rarity-${(value || 'common').toLowerCase()}`}>{value}</span>; }
export function Price({ value, gem = false }) { const Icon = gem ? Gem : Coins; return <span className={`price ${gem ? 'gem' : ''}`}><Icon size={15} /> {format(value)}</span>; }
export function Progress({ current, max, colour = 'gold' }) { return <div className={`progress ${colour}`} role="progressbar" aria-valuemin={0} aria-valuemax={max || 1} aria-valuenow={Math.min(current || 0, max || 1)}><span style={{ width: `${Math.max(0, Math.min(100, (current || 0) / (max || 1) * 100))}%` }} /></div>; }
export function Image({ id, alt = '', size = 160, className = '', fallback: Fallback = Package }) {
  const [stage, setStage] = useState(0);
  useEffect(() => { setStage(0); }, [id]);
  if (!id || stage > 1) return <div className={`art fallback ${className}`}><Fallback size={28} /></div>;
  return <img className={`art ${className}`} loading="lazy" src={stage === 0 ? art(id, size) : directArt(id)} alt={alt} onError={() => setStage(value => value + 1)} />;
}

export function Loading({ label = 'Opening the vault…' }) { return <div className="loading" role="status"><i />{label}</div>; }
export function DataError({ error, retry }) { return <div className="error-block" role="alert"><p>{error}</p>{retry && <button type="button" className="button secondary small" onClick={() => retry()}>Try again</button>}</div>; }
export function Gate({ title = 'Your adventure starts here', description = 'Sign in to save your progress and play with other collectors.' }) {
  const { showAuth } = useApp();
  return <Panel><Empty icon={LockKeyhole} title={title} description={description}><div className="button-row"><button className="button primary" type="button" onClick={() => showAuth('login')}>Sign in <ArrowRight size={16} /></button><button className="button secondary" type="button" onClick={() => showAuth('signup')}>Create account</button></div></Empty></Panel>;
}
export function SearchInput({ value, onChange, placeholder = 'Search…' }) {
  return <label className="search-input"><Search size={16} /><input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

export function CollectionTile({ item, onClick, action }) {
  return <button type="button" className={`collectible ${item.discovered ? '' : 'locked'}`} onClick={() => onClick?.(item)}><Image id={item.art} alt={item.discovered ? item.name : ''} /><strong>{item.discovered ? item.name : '???'}</strong><Rarity value={item.rarity} />{item.quantity > 1 && <small>×{item.quantity}</small>}{action}</button>;
}


// PlayerSearch is used by Trade, Friends, and Clans in social-pages.jsx.
// It expects the "players" state endpoint to return { players: [{ id, name, username }] }.
// The current local-demo api() above does not provide a player directory, so this
// component clearly reports that search is unavailable until that endpoint exists.
export function PlayerSearch({ label = 'Find a player', onPick }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(false);
  const searchQuery = query.trim();
  const { data, loading, error, reload } = useData(
    'players',
    `q=${encodeURIComponent(searchQuery)}`,
    0,
    searchQuery.length >= 2
  );

  const players = Array.isArray(data?.players)
    ? data.players
    : Array.isArray(data?.entries)
      ? data.entries
      : [];

  return (
    <div className="form-stack player-search">
      <label>
        {label}
        <input
          type="search"
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setSelected(false);
          }}
          placeholder="Enter a player name or username"
          autoComplete="off"
        />
      </label>

      {searchQuery.length < 2 ? (
        <p className="muted">Type at least 2 characters to search.</p>
      ) : loading ? (
        <p className="muted">Searching players…</p>
      ) : error ? (
        <div className="error-block" role="alert">
          <p>{error}</p>
          <button type="button" className="button secondary small" onClick={() => reload()}>
            Try again
          </button>
        </div>
      ) : players.length > 0 ? (
        <div className="player-search-results" role="list">
          {players.map(person => (
            <button
              type="button"
              className="row player-search-result"
              key={person.id}
              onClick={() => {
                setSelected(true);
                onPick?.(person);
              }}
            >
              <span>
                <strong>{person.name || person.username || 'Collector'}</strong>
                {person.username && person.name && (
                  <small className="muted">@{person.username}</small>
                )}
              </span>
              <span className="button secondary small">Select</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted" role="status">
          No players found. If this is a new Lootlet account, player search needs a connected
          player-directory endpoint before trade, friend requests, and clan invitations can work.
        </p>
      )}

      {selected && <p className="muted" role="status">Player selected.</p>}
    </div>
  );
}
