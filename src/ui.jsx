import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Coins, Crown, Gem, LockKeyhole, Package, Search, X } from 'lucide-react';

export const AppContext = createContext({});
export const useApp = () => useContext(AppContext);
export const pathFor = page => page === 'home' ? '/' : `/play/${page}`;
export const format = number => new Intl.NumberFormat().format(number ?? 0);
export const date = input => input ? new Date(input).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
export const time = input => new Date(input).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const art = (id, width = 180) => id ? `/.netlify/images?url=${encodeURIComponent(`/api/art/${id}`)}&w=${width}&fm=webp` : '';
export const directArt = id => id ? `/api/art/${id}` : '';
export const duration = milliseconds => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}h ` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}m ${String(seconds % 60).padStart(2, '0')}s`;
};

export async function api(path, options) {
  const response = await fetch(`/api/${path}`, { credentials: 'same-origin', ...options });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new Error(value?.error || 'Could not connect to Lootlet. Try again.');
  return value;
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

export function useLive({ enabled, watch, receive }) {
  const socket = useRef(null);
  const watchRef = useRef(watch);
  const listener = useRef(receive);
  watchRef.current = watch;
  listener.current = receive;
  const [connected, setConnected] = useState(false);
  const send = useCallback(data => { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(data)); }, []);
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let retry;
    let attempts = 0;
    let client;
    function connect() {
      if (stopped) return;
      client = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/live`);
      socket.current = client;
      client.onopen = () => { attempts = 0; setConnected(true); if (watchRef.current) send(watchRef.current); };
      client.onmessage = event => { try { listener.current?.(JSON.parse(event.data)); } catch { return; } };
      client.onclose = () => { if (!stopped) { setConnected(false); retry = setTimeout(connect, Math.min(15_000, 1200 * 2 ** attempts++)); } };
    }
    connect();
    const heartbeat = setInterval(() => send({ kind: 'ping' }), 20_000);
    return () => { stopped = true; clearTimeout(retry); clearInterval(heartbeat); if (client) client.close(); socket.current = null; setConnected(false); };
  }, [enabled, send]);
  const watchKey = watch ? JSON.stringify(watch) : '';
  useEffect(() => { if (connected && watchKey) send(JSON.parse(watchKey)); }, [watchKey, connected, send]);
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
  return id ? <img className={`art ${className}`} loading="lazy" src={art(id, size)} alt={alt} onError={event => { if (!event.currentTarget.src.endsWith(directArt(id))) event.currentTarget.src = directArt(id); }} /> : <div className={`art fallback ${className}`}><Fallback size={28} /></div>;
}

export function Loading({ label = 'Opening the vault…' }) { return <div className="loading" role="status"><i />{label}</div>; }
export function DataError({ error, retry }) { return <div className="error-block" role="alert"><p>{error}</p>{retry && <button type="button" className="button secondary small" onClick={() => retry()}>Try again</button>}</div>; }
export function Gate({ title = 'Your adventure starts here', description = 'Sign in to save your progress and play with other collectors.' }) {
  const { showAuth } = useApp();
  return <Panel><Empty icon={LockKeyhole} title={title} description={description}><div className="button-row"><button className="button primary" type="button" onClick={() => showAuth('login')}>Sign in <ArrowRight size={16} /></button><button className="button secondary" type="button" onClick={() => showAuth('signup')}>Create account</button></div></Empty></Panel>;
}
export function SearchInput({ value, onChange, placeholder = 'Search…' }) { return <label className="search"><Search size={16} /><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} /></label>; }
export function PlayerSearch({ onPick, label = 'Select', placeholder = 'Search player names' }) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  useEffect(() => {
    if (!query.trim()) { setUsers([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => api(`players?q=${encodeURIComponent(query)}`, { signal: controller.signal }).then(setUsers).catch(() => { if (!controller.signal.aborted) setUsers([]); }), 280);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return <div className="player-search"><SearchInput value={query} onChange={setQuery} placeholder={placeholder} />{users.map(player => <div className="row" key={player.id}><span>{player.name}</span><button className="button secondary small" type="button" onClick={() => onPick(player)}>{label}</button></div>)}</div>;
}

export function Modal({ title, children, close, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => { const current = dialog.current; if (!current.open) current.showModal(); return () => { if (current.open) current.close(); }; }, []);
  return <dialog ref={dialog} className={`modal ${wide ? 'wide' : ''}`} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current) close(); }}><div className="modal-content"><header><h2>{title}</h2><button className="icon-button" type="button" onClick={close} aria-label="Close"><X size={20} /></button></header>{children}</div></dialog>;
}

export function CollectionTile({ item, onClick }) {
  return item.discovered || item.name ? <button type="button" className="collectible" onClick={() => onClick(item)}><Image id={item.art} alt={item.name} /><strong>{item.name}</strong><Rarity value={item.rarity} />{item.quantity > 1 && <span className="quantity">×{item.quantity}</span>}</button> : <div className="collectible mystery"><div className="art fallback"><LockKeyhole size={20} /></div><strong>Undiscovered</strong><Rarity value={item.rarity} /></div>;
}

export const ClaimLabel = ({ done, text = 'Claim' }) => done ? <><Check size={15} /> Collected</> : text;
export const Brand = () => <span className="brand"><span className="brand-emblem"><Crown size={23} strokeWidth={2.4} /></span><span>LOOTLET<small>THE COLLECTOR’S VAULT</small></span></span>;
