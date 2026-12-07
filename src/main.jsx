import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Award, Bell, BookOpen, ChevronDown, ChevronRight, CircleHelp, Coins, Compass, Crown, Fish, Gamepad2, Gem, Gift, House, LayoutGrid, LogIn, Menu, MessageCircle, Package, Repeat2, Settings, Shield, ShieldAlert, ShoppingBag, Sparkles, Store, Swords, Trophy, UserRound, Warehouse, X } from 'lucide-react';
import { api, AppContext, Brand, format, Link, Loading, Modal, pathFor } from './ui.jsx';
import { Home, Help, Rewards, Notifications } from './home.jsx';
import { useVaultAudio } from './audio.js';
import './styles.css';

const logout = async () => { try { await api('auth/logout', { method: 'POST' }); } catch { /* ignore */ } };
const handleAuthCallback = async () => null;
const onAuthChange = () => () => {};

const feature = (module, name) => lazy(() => module().then(value => ({ default: value[name] })));
const packPages = () => import('./pack-pages.jsx');
const socialPages = () => import('./social-pages.jsx');
const worldPages = () => import('./world-pages.jsx');
const accountPages = () => import('./account-pages.jsx');
const routes = {
  home: Home, 'how-to-play': Help, 'pack-hub': feature(packPages, 'PackHub'), market: feature(packPages, 'Market'), inventory: feature(packPages, 'Inventory'),
  trade: feature(socialPages, 'Trade'), chat: feature(socialPages, 'Chat'), bazaar: feature(packPages, 'Bazaar'), fishing: feature(worldPages, 'Fishing'), collection: feature(packPages, 'Collection'),
  leaderboard: feature(accountPages, 'Leaderboard'), clans: feature(socialPages, 'Clans'), islands: feature(() => import('./islands.jsx'), 'Islands'), games: feature(worldPages, 'Games'),
  events: feature(worldPages, 'Events'), achievements: feature(accountPages, 'Achievements'), profile: feature(accountPages, 'Profile'), settings: feature(accountPages, 'SettingsPage'),
  owner: feature(() => import('./owner.jsx'), 'Owner'), rewards: Rewards, notifications: Notifications,
  hacker: feature(() => import('./hacker.jsx'), 'HackerEvent'), badges: feature(() => import('./badges.jsx'), 'BadgesPage'),
};
const groups = [
  ['PLAY', [['home', 'Home', House], ['how-to-play', 'How to Play', BookOpen], ['pack-hub', 'Pack Hub', Package], ['market', 'Market', Store], ['inventory', 'Inventory', Warehouse], ['collection', 'Collection', LayoutGrid]]],
  ['COMMUNITY', [['trade', 'Trade', Repeat2], ['chat', 'Chat', MessageCircle], ['bazaar', 'Bazaar', ShoppingBag], ['clans', 'Clans', Shield], ['leaderboard', 'Leaderboard', Trophy]]],
  ['EXPLORE', [['fishing', 'Fishing', Fish], ['islands', 'Islands', Compass], ['games', 'Games', Gamepad2], ['hacker', 'Hacker Event', ShieldAlert], ['events', 'Events', Sparkles], ['achievements', 'Achievements', Swords]]],
  ['ACCOUNT', [['profile', 'Profile', UserRound], ['badges', 'Badges', Award], ['settings', 'Settings', Settings], ['rewards', 'Rewards', Gift], ['notifications', 'Notifications', Bell], ['owner', 'Owner Hub', Crown]]],
];
const allRoutes = groups.flatMap(([, items]) => items);
const currentRoute = () => {
  const [, prefix, slug, ...rest] = location.pathname.split('/');
  return { page: prefix === 'play' && Object.hasOwn(routes, slug) ? slug : 'home', part: rest.filter(Boolean).join('/'), search: new URLSearchParams(location.search) };
};

function Auth({ mode, change, close, onSession }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const title = { signup: 'Create your account', login: 'Welcome back', recover: 'Reset your password', password: 'Choose a new password', invite: 'Accept your Lootlet invitation' }[mode];
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const email = form.get('email');
      const password = form.get('password');
      if (mode === 'signup') {
        const name = form.get('name');
        await api('auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name, password }) });
      } else if (mode === 'login') {
        await api('auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      } else if (mode === 'recover') {
        setMessage('Password reset is not available yet. Contact support.');
        setBusy(false); return;
      }
      await onSession();
      close();
    } catch (failure) { setError(failure.message || 'Could not complete sign-in.'); }
    finally { setBusy(false); }
  }
  return <Modal title={title} close={close}><div className="auth-intro"><div className="empty-icon"><Crown size={23} /></div><p>{mode === 'signup' ? 'Join the vault to create packs, earn rewards and play with friends.' : 'Your packs and progress are linked to your Lootlet account.'}</p></div><form className="form-stack" onSubmit={submit}>
    {mode === 'signup' && <label>Display name<input name="name" placeholder="Your collector name" required minLength={2} maxLength={32} autoComplete="nickname" /></label>}
    {mode !== 'password' && mode !== 'invite' && <label>Email address<input name="email" type="email" placeholder="you@example.com" required autoComplete="email" /></label>}
    {mode !== 'recover' && <label>Password<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 8} /></label>}
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
    <button className="button primary" type="submit" disabled={busy}>{busy ? 'One moment…' : { signup: 'Create account', login: 'Sign in', recover: 'Send reset link', password: 'Save password', invite: 'Accept invitation' }[mode]}<ArrowRight size={17} /></button>
  </form><div className="auth-links">{mode === 'login' ? <><button className="plain" onClick={() => change('signup')}>Create an account</button><button className="plain" onClick={() => change('recover')}>Forgot password?</button></> : <button className="plain" onClick={() => change('login')}>Back to sign in</button>}</div></Modal>;
}


   

class PageBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('Lootlet page failed to render:', error, info); }
  render() {
    if (this.state.error) return <div className="error-block" role="alert"><p><strong>This page hit an error.</strong> {this.state.error.message}</p><button type="button" className="button secondary small" onClick={() => this.setState({ error: null })}>Try again</button></div>;
    return this.props.children;
  }
}

function CoinsBackground() {
  return <div className="ambient" aria-hidden="true">{Array.from({ length: 17 }, (_, index) => <i className={index % 3 === 0 ? 'falling-spark' : 'falling-coin'} key={index} style={{ '--left': `${(7 + index * 37) % 100}%`, '--size': `${8 + index * 7 % 20}px`, '--speed': `${12 + index * 7 % 16}s`, '--delay': `${-index * 2.7}s`, '--drift': `${index % 2 ? -64 : 85}px` }} />)}</div>;
}

function App() {
  const [route, setRoute] = useState(currentRoute);
  const [session, setSession] = useState({ player: null, owner: false, unread: 0 });
  const [offset, setOffset] = useState(0);
  const [sessionError, setSessionError] = useState('');
  const [sessionLoading, setSessionLoading] = useState(true);
  const [menu, setMenu] = useState(false);
  const [accountMenu, setAccountMenu] = useState(false);
  const [auth, setAuth] = useState('');
  const invite = useRef('');
  const [toast, setToast] = useState(null);
  const [reveal, setReveal] = useState(null);
  const [gemsExchange, setGemsExchange] = useState(false);
  const [refreshKey, setRefresh] = useState(0);
  const treasureSound = useVaultAudio(session.player?.settings);
  const soundRef = useRef(treasureSound);
  soundRef.current = treasureSound;
  const toastTimer = useRef();
  const flash = useCallback((text, error = false) => { clearTimeout(toastTimer.current); setToast({ text, error }); toastTimer.current = setTimeout(() => setToast(null), error ? 6500 : 4400); }, []);
  const refreshMe = useCallback(async () => {
    try {
      const data = await api('me');
      setSession(data); setOffset(data.clock - Date.now()); setSessionError('');
      if (data.hourlyGrant?.coins > 0) flash(`Hourly reward +${data.hourlyGrant.coins} coins${data.hourlyGrant.count > 1 ? ` (${data.hourlyGrant.count} hours)` : ''}`);
      return data;
    } catch (error) { setSessionError(error.message); return null; }
    finally { setSessionLoading(false); }
  }, [flash]);
  const refresh = useCallback(() => setRefresh(value => value + 1), []);
  const syncSession = useCallback(async () => { const session = await refreshMe(); refresh(); if (session?.player) { invite.current = ''; setAuth(''); } }, [refresh, refreshMe]);
  useEffect(() => {
    let unsubscribe;
    let cancelled = false;
    async function prime() {
      try {
        const callback = await handleAuthCallback();
        if (callback?.type === 'recovery') setAuth('password');
        else if (callback?.type === 'invite' && callback.token) { invite.current = callback.token; setAuth('invite'); }
        else if (callback?.type === 'confirmation') flash('Email confirmed. Welcome to Lootlet.');
      } catch (error) { if (location.hash) flash(error.message, true); }
      if (cancelled) return;
      await refreshMe();
      if (!cancelled) unsubscribe = onAuthChange(() => { refreshMe(); refresh(); });
    }
    prime();
    const timer = setInterval(() => { if (!document.hidden) refreshMe(); }, 45_000);
    const pop = () => { setRoute(currentRoute()); setMenu(false); setAccountMenu(false); };
    addEventListener('popstate', pop);
    return () => { cancelled = true; unsubscribe?.(); clearInterval(timer); removeEventListener('popstate', pop); };
  }, [flash, refresh, refreshMe]);
  const navigate = useCallback((page, part = '', search = '') => {
    const path = `${pathFor(page)}${part ? `/${encodeURIComponent(part)}` : ''}${search ? `?${search}` : ''}`;
    if (location.pathname + location.search !== path) history.pushState({}, '', path);
    setRoute(currentRoute()); setMenu(false); setAccountMenu(false); window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  const action = useCallback(async (name, payload = {}, config = {}) => {
    if (!session.player) { setAuth('login'); return null; }
    try {
      const result = await api('action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, action: name }) });
      if (!config.quiet) {
        if (result.message) flash(result.message);
        refresh(); refreshMe();
      }
      if (result.reward || result.fish || (name === 'pack.open' && result.item)) { soundRef.current(); setReveal(result); }
      return result;
    } catch (error) { if (!config.silent) flash(error.message, true); return null; }
  }, [flash, refresh, refreshMe, session.player?.id]);
  useEffect(() => { document.title = route.page === 'home' ? 'Lootlet — The Collector’s Vault' : `${allRoutes.find(entry => entry[0] === route.page)?.[1] || 'Lootlet'} · Lootlet`; }, [route.page]);
  const Page = routes[route.page];
  const player = session.player;
  const settings = player?.settings ?? {};
  const selected = allRoutes.find(entry => entry[0] === route.page);
  const signOut = async () => { try { await logout(); await syncSession(); navigate('home'); flash('Signed out. See you at the vault!'); } catch (error) { flash(error.message, true); } };
  const context = { ...session, route, offset, sessionLoading, refreshKey, refresh, refreshMe, navigate, action, flash, showAuth: setAuth };
  return <AppContext.Provider value={context}>
    {settings.coinsAnimation !== false && <CoinsBackground />}
    {menu && <button className="mobile-shade" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'open' : ''}`}>
      <Link className="brand-link" to="home" aria-label="Lootlet home"><Brand /></Link>
      <nav aria-label="Main navigation">{groups.map(([title, items]) => <div className="nav-section" key={title}><p>{title}</p>{items.filter(([page]) => page !== 'owner' || session.owner).map(([page, label, Icon]) => <Link key={page} className={`nav-link ${route.page === page ? 'active' : ''}`} to={page} aria-current={route.page === page ? 'page' : undefined}><Icon size={17} strokeWidth={1.9} /><span>{label}</span>{route.page === page && <ChevronRight size={14} />}</Link>)}</div>)}</nav>
      <div className="sidebar-foot"><CircleHelp size={15} /> <Link to="how-to-play">Collector’s handbook</Link></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-toggle" aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button><span className="bread-world">Lootlet</span><ChevronRight size={14} className="bread-world" /><strong>{route.page === 'home' ? 'Dashboard' : selected?.[1]}</strong></div><div className="top-actions">
        <span className="wallet coins" title="Coins"><Coins size={17} />{player ? format(player.coins) : '—'}</span><button type="button" className="wallet gems clickable" title="Gem Exchange" onClick={() => player && setGemsExchange(true)}><Gem size={16} />{player ? format(player.gems) : '—'}</button>
        <Link to="notifications" className="icon-button toolbar-icon" aria-label="Notifications"><Bell size={18} />{session.unread > 0 && settings.notifications !== false && <i />}</Link><Link to="rewards" className="icon-button toolbar-icon reward-icon" aria-label="Rewards"><Gift size={18} /></Link>
        {player ? <div className="account-menu"><button type="button" className="account" onClick={() => setAccountMenu(!accountMenu)} aria-expanded={accountMenu}><span className="account-badge"><img src="/img/mascot.svg" alt="" /></span><span className="account-name">{player.name}</span><ChevronDown size={14} /></button>{accountMenu && <div className="account-popover"><Link to="profile">My profile</Link><Link to="settings">Settings</Link><button className="plain" onClick={signOut}>Sign out</button></div>}</div> : <button type="button" className="button top-sign" onClick={() => setAuth('login')}><LogIn size={15} /> <span>Sign in</span></button>}
      </div></header>
      <main id="main" className="main-content">
        {sessionError && <div className="system-note" role="status">{sessionError} <button type="button" onClick={refreshMe} className="plain">Retry</button></div>}
        <Suspense fallback={<Loading />}><PageBoundary key={route.page}><Page /></PageBoundary></Suspense>
        <footer className="site-footer"><span><Crown size={14} /> LOOTLET</span><Link to="how-to-play">Traveler’s guide</Link><Link to="settings">Settings</Link></footer>
      </main>
    </div>
    {auth && <Auth key={auth} mode={auth} change={setAuth} close={() => { invite.current = ''; setAuth(''); }} onSession={syncSession} invite={invite.current} />}
    {toast && <div className={`toast ${toast.error ? 'bad' : ''}`} role="status"><Sparkles size={18} /><span>{toast.text}</span><button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setToast(null)}><X size={16} /></button></div>}
    {reveal && <Modal title={reveal.item ? 'Blook discovered!' : reveal.fish ? 'A new catch!' : 'Reward collected'} close={() => setReveal(null)}><div className="reveal"><Sparkles size={29} />{reveal.item?.art && <img src={`/api/art/${reveal.item.art}`} alt={reveal.item.name} />}<strong>{reveal.item?.name || reveal.fish?.name || 'Into the vault'}</strong><p>{reveal.item?.rarity || (reveal.fish ? `${reveal.fish.rarity} · +${reveal.fish.coins} coins` : Object.entries(reveal.reward || {}).filter(([, amount]) => amount).map(([currency, amount]) => `+${amount} ${currency.toUpperCase()}`).join(' · '))}</p><button className="button primary" onClick={() => setReveal(null)}>Continue</button></div></Modal>}
    {gemsExchange && player && <Modal title="Gem Exchange" close={() => setGemsExchange(false)}><div className="gems-exchange"><div className="exchange-row"><Coins size={18} /> <strong>{format(player.coins)}</strong> coins available</div><div className="exchange-row"><Gem size={18} /> <strong>{format(player.gems)}</strong> gems</div><p className="muted">Exchange rate: 1,000 coins = 1 gem</p><form className="form-stack" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const amount = Number(form.get('amount')); if (amount > 0 && amount * 1000 <= player.coins) { const result = await action('gems.exchange', { amount }); if (result) setGemsExchange(false); } }}><label>Gems to exchange<input name="amount" type="number" min="1" max={Math.floor(player.coins / 1000) || 1} defaultValue="1" required /></label><p className="muted small-text">Cost: 1,000 coins per gem</p><button type="submit" className="button primary" disabled={player.coins < 1000}>Exchange</button></form></div></Modal>}
  </AppContext.Provider>;
}

createRoot(document.getElementById('root')).render(<App />);
