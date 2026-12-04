import { useState } from 'react';
import { ArrowRight, Bell, BookOpen, CalendarDays, Check, ChevronRight, Clock3, Coins, Compass, Crown, Fish, Gamepad2, Gem, Gift, Layers3, LockKeyhole, Package, Plus, Repeat2, Shield, Sparkles, Store, Target, Trophy, Zap } from 'lucide-react';
import { date, duration, Empty, format, Gate, Image, Link, Loading, PageTitle, Panel, Price, Progress, Rarity, Status, TextLink, useApp, useClock, useData } from './ui.jsx';
import { fishLevel, guide, level, missions, modes, period, rarities } from './rules.js';

const missionsIcons = [Fish, Package, Gift, Fish, Gamepad2, Compass];

function RewardCard({ type, data }) {
  const { player, action, showAuth } = useApp();
  const clock = useClock();
  const isDaily = type === 'daily';
  const Icon = isDaily ? Gift : Clock3;
  const interval = isDaily ? 86_400_000 : 3_600_000;
  const claimed = data?.claims?.includes(`${type}:${period(type, clock)}`);
  const wait = (Math.floor(clock / interval) + 1) * interval - clock;
  return <article className={`reward-row ${isDaily ? 'daily' : 'hourly'}`}><div className="reward-symbol"><Icon size={20} /></div><div><strong>{isDaily ? 'Daily Reward' : 'Hourly Reward'}</strong><small>{claimed ? `Resets in ${duration(wait)}` : isDaily ? 'Ready to collect' : `Resets in ${duration(wait)}`}</small></div><button className={`button small ${isDaily ? 'primary' : 'secondary'}`} type="button" disabled={claimed} onClick={() => player ? action('reward.claim', { type }) : showAuth('login')}>{claimed ? <Check size={16} /> : 'Claim'}</button></article>;
}

function Missions({ data, initial = 'daily' }) {
  const [scope, setScope] = useState(initial);
  const { player, action } = useApp();
  const clock = useClock();
  return <Panel icon={Target} title="Missions" className="mission-panel" action={<span className="section-chip"><Zap size={12} /> EARN XP</span>}><div className="segment"><button type="button" className={scope === 'daily' ? 'selected' : ''} onClick={() => setScope('daily')}>Daily</button><button type="button" className={scope === 'weekly' ? 'selected' : ''} onClick={() => setScope('weekly')}>Weekly</button></div>
    <div className="mission-list">{missions.map(([type, name, metric, goal, coins], index) => {
      if (type !== scope) return null;
      const Icon = missionsIcons[index % missionsIcons.length] || Target;
      const current = player?.stats?.[type]?.period === period(type, clock) ? player.stats[type][metric] || 0 : 0;
      const claimed = data?.claims?.includes(`mission:${index}:${period(type, clock)}`);
      const link = { fish: 'fishing', created: 'pack-hub', opens: 'inventory', played: 'games', props: 'islands' }[metric];
      return <div className="mission" key={name}><span className="mission-icon"><Icon size={16} /></span><div className="mission-main"><Link to={link}>{name}</Link><div><Progress current={current} max={goal} /><small>{Math.min(current, goal)}/{goal}</small></div></div>{current >= goal ? <button disabled={claimed} className="button secondary small" onClick={() => action('reward.claim', { type: 'mission', id: index })}>{claimed ? <Check size={14} /> : 'Claim'}</button> : <span className="mission-coins">+{coins}<Coins size={13} /></span>}</div>;
    })}</div>
  </Panel>;
}

const adventures = [
  ['pack-hub', 'Pack Hub', 'Design packs and bring your Blooks to life.', Package, 'violet'], ['market', 'Market', 'Browse owner-approved pack listings.', Store, 'green'], ['fishing', 'Fishing', 'Cast a line and discover rare fish.', Fish, 'blue'], ['islands', 'Islands', 'Build and explore in multiplayer 3D.', Compass, 'amber'],
];

function Adventure({ to, title, description, icon: Icon, colour }) {
  return <Link className={`adventure ${colour}`} to={to}><span className="adventure-symbol"><Icon size={22} strokeWidth={1.8} /></span><div><strong>{title}</strong><small>{description}</small></div><ChevronRight size={16} /></Link>;
}

export function Home() {
  const { player, showAuth } = useApp();
  const { data, error, reload } = useData('home', '', 60_000);
  const xp = player?.xp || 0;
  const discovered = data?.collection?.groups?.reduce((sum, group) => sum + group.items.filter(item => item.discovered).length, 0) ?? 0;
  const slots = data?.collection?.total || 0;
  return <div className="home">
    {data?.announcement && <div className="system-note"><Bell size={16} /> {data.announcement}</div>}
    {data?.maintenance && <div className="system-note">Lootlet is in maintenance mode. You can still browse, but changes are paused.</div>}
    <div className="home-intro"><div className="eyebrow"><span className="eyebrow-line" /> PLAYER DASHBOARD</div><h1>{player ? `Welcome back, ${player.name}` : 'Welcome to Lootlet'}</h1><p>{data?.tagline || 'Your vault, your collection, your adventure.'}</p></div>
    <section className="hero"><img className="hero-image" src="/.netlify/images?url=/img/treasure.png&w=1620&fm=webp" onError={event => { if (!event.currentTarget.src.endsWith('/img/treasure.png')) event.currentTarget.src = '/img/treasure.png'; }} alt="" fetchPriority="high" /><div className="hero-overlay" /><div className="hero-content"><div className="hero-kicker"><Sparkles size={14} /> THE COLLECTOR’S VAULT</div><h2>Fortune favors<br /> <em>the curious.</em></h2><p>Create packs, discover rare Blooks, and make a world of your own.</p><div className="hero-actions"><Link to="pack-hub" className="button primary"><Package size={17} /> Explore Pack Hub <ArrowRight size={16} /></Link><Link to="how-to-play" className="button hero-secondary"><BookOpen size={16} /> How to Play</Link></div></div><span className="hero-corner" aria-hidden="true"><Sparkles size={18} /></span></section>
    <div className="stat-grid">
      <Link to="profile" className="stat-card"><span className="stat-symbol gold"><Crown size={21} /></span><div><span>PLAYER LEVEL</span><strong>{player ? `Level ${level(xp)}` : 'Unranked'}</strong><div className="stat-progress"><Progress current={xp % 100} max={100} /><small>{xp % 100}/100 XP</small></div></div></Link>
      <Link to="rewards" className="stat-card"><span className="stat-symbol gold"><Coins size={21} /></span><div><span>COINS</span><strong>{player ? format(player.coins) : '—'}</strong><small>Vault balance</small></div></Link>
      <Link to="rewards" className="stat-card"><span className="stat-symbol amethyst"><Gem size={21} /></span><div><span>GEMS</span><strong>{player ? format(player.gems) : '—'}</strong><small>Upgrade currency</small></div></Link>
      <Link to="collection" className="stat-card"><span className="stat-symbol emerald"><Layers3 size={21} /></span><div><span>COLLECTION</span><strong>{discovered}<span className="stat-muted"> / {slots}</span></strong><small>Blooks discovered</small></div></Link>
    </div>
    <div className="dashboard-grid">
      <div className="dashboard-main">
        <section className="explore"><div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> CHOOSE YOUR ADVENTURE</div><h2>Explore Lootlet</h2></div><TextLink to="how-to-play">World guide</TextLink></div><div className="adventure-grid">{adventures.map(([to, title, description, Icon, colour]) => <Adventure key={to} {...{ to, title, description, colour }} icon={Icon} />)}</div></section>
        <Panel title="Featured Packs" icon={Package} action={<TextLink to="market">Visit Market</TextLink>}>
          {data?.featured?.length ? <div className="feature-pack-row">{data.featured.slice(0, 4).map(row => <Link key={row.id} to="market"><Image id={row.pack.icon} alt="" /><strong>{row.pack.name}</strong><Price value={row.price} /></Link>)}</div> : <Empty compact icon={Package} title="No featured packs yet" description="Only approved listings appear here. Create a pack to get started."><Link to="pack-hub" className="button secondary small"><Plus size={15} /> Create a pack</Link></Empty>}
        </Panel>
        <Panel title="Recently Discovered" icon={Layers3} action={<TextLink to="collection" />}>
          {data?.collection?.recent?.length ? <div className="feature-pack-row">{data.collection.recent.map(item => <Link key={item.id} to="collection"><Image id={item.art} alt="" /><strong>{item.name}</strong><Rarity value={item.rarity} /></Link>)}</div> : <Empty compact icon={LockKeyhole} title="No discoveries yet" description="Open an owned pack to discover your first Blook." />}
        </Panel>
        <div className="activity-grid">
          <Panel title="Fishing Progress" icon={Fish} action={<TextLink to="fishing">Fish</TextLink>}><p>Angler level {fishLevel(player?.stats?.fishXp)} · {player?.stats?.fish || 0} caught</p><Progress current={(player?.stats?.fishXp || 0) % 75} max={75} colour="green" /></Panel>
          <Panel title="Clan Activity" icon={Shield} action={<TextLink to="clans">Clans</TextLink>}><p>{data?.clan ? `You represent ${data.clan}.` : 'Find a crew to earn clan XP together.'}</p></Panel>
          <Panel title="Recent Trades" icon={Repeat2} action={<TextLink to="trade">Trade</TextLink>}><p>{data?.trades?.length ? `${data.trades.length} recent trade${data.trades.length === 1 ? '' : 's'} to review.` : 'No recent trades.'}</p></Panel>
          <Panel title="Featured Islands" icon={Compass} action={<TextLink to="islands">Islands</TextLink>}><p>{data?.featuredIslands?.map(row => row.name).join(' · ') || 'Discover islands as players share them.'}</p></Panel>
        </div>
      </div>
      <div className="dashboard-side"><Panel icon={Gift} title="Vault Rewards" className="rewards-panel" action={<TextLink to="rewards">View all</TextLink>}><RewardCard type="daily" data={data} /><RewardCard type="hourly" data={data} /></Panel><Missions data={data} />
        <Panel title="Current Events" icon={CalendarDays} action={<TextLink to="events" />}>
          {data?.events?.length ? data.events.map(row => <Link className="row" key={row.id} to="events"><span>{row.data.name}</span><Status value="Live" /></Link>) : <Empty compact icon={CalendarDays} title="No live events" description="New challenges will appear when they’re scheduled." />}
        </Panel>
        <Panel title="Recommended Games" icon={Gamepad2} action={<TextLink to="games" />}><div className="mini-list">{modes.slice(0, 3).map(mode => <Link key={mode} to="games"><Gamepad2 size={16} />{mode}<ChevronRight size={15} /></Link>)}</div></Panel>
      </div>
    </div>
    {error && <div className="system-note" role="status">Live dashboard data is temporarily unavailable. <button type="button" className="plain" onClick={() => reload()}>Retry</button></div>}
    {!player && <div className="short-callout"><div><strong>Make it yours.</strong><p>Create an account to start collecting and earn your first rewards.</p></div><button className="button primary" type="button" onClick={() => showAuth('signup')}>Join Lootlet <ArrowRight size={16} /></button></div>}
  </div>;
}

export function Rewards() {
  const { player, sessionLoading } = useApp();
  const { data } = useData('rewards', '', 0, Boolean(player));
  return <><PageTitle icon={Gift} title="Vault Rewards" description="Collect your daily and hourly rewards, and earn more by completing missions." />{sessionLoading ? <Loading /> : !player ? <Gate title="Claim your vault rewards" /> : <div className="columns"><Panel title="Claim rewards" icon={Gift}><RewardCard type="daily" data={data} /><RewardCard type="hourly" data={data} /><p className="muted small-text">Daily: <Price value={data?.rewards?.daily ?? 75} /> and <Price value={data?.rewards?.gems ?? 2} gem /> · Hourly: <Price value={data?.rewards?.hourly ?? 25} /></p></Panel><Missions data={data} /></div>}</>;
}

export function Notifications() {
  const { player, action, sessionLoading } = useApp();
  const { data, loading, error, reload } = useData('notifications', '', 20_000, Boolean(player));
  return <><PageTitle icon={Bell} title="Notifications" description="Keep track of invites, trade updates, messages, and listing reviews." action={data?.notices?.some(row => row.status === 'unread') && <button className="button secondary" type="button" onClick={() => action('notice.read')}>Mark all read</button>} />{sessionLoading || loading ? <Loading /> : !player ? <Gate title="Sign in to view notifications" /> : <Panel>{error ? <div className="system-note">{error} <button className="plain" onClick={() => reload()}>Retry</button></div> : data?.notices?.length ? data.notices.map(row => <Link className="row notice" to={row.data.link?.split('/').pop() || 'home'} key={row.id}><Bell size={17} /><div><strong>{row.data.text}</strong><small>{date(row.created)}</small></div><Status value={row.status} /></Link>) : <Empty icon={Bell} title="You’re all caught up" description="New notifications will show up here." />}</Panel>}</>;
}

const guideIcons = [Package, Crown, Store, Layers3, Gem, Repeat2, Fish, Shield, Gamepad2, Sparkles];
const guidePages = ['pack-hub', 'collection', 'inventory', 'collection', 'rewards', 'trade', 'fishing', 'clans', 'games', 'chat'];

export function Help() {
  const [step, setStep] = useState(0);
  const Icon = guideIcons[step % guideIcons.length] || BookOpen;
  return <><PageTitle icon={BookOpen} title="How to Play" description="Your field guide to packs, Blooks, and everything beyond the vault." /><div className="guide-layout"><Panel title="Collector’s handbook" icon={BookOpen}><ol className="step-list">{guide.map(([title], index) => <li key={title}><button className={index === step ? 'selected' : ''} type="button" onClick={() => setStep(index)}><span>{String(index + 1).padStart(2, '0')}</span>{title}<ChevronRight size={15} /></button></li>)}</ol></Panel><Panel className="guide-feature"><div className="orb"><Icon size={51} strokeWidth={1.45} /></div><div className="eyebrow">GUIDE {step + 1} OF {guide.length}</div><h2>{guide[step][0]}</h2><p>{guide[step][1]}</p>{step === 1 && <div className="tag-list">{rarities.map(rarity => <Rarity key={rarity} value={rarity} />)}</div>}<div className="button-row"><Link to={guidePages[step]} className="button primary">Try it <ArrowRight size={16} /></Link><button type="button" className="button secondary" onClick={() => setStep((step + 1) % guide.length)}>Next guide</button></div></Panel></div><Panel title="Frequently asked questions" icon={BookOpen} className="spaced"><details><summary>Does publishing a pack automatically put it on the Market?</summary><p>No. You can publish without selling. To sell, opt in and submit the pack for owner approval as a separate step.</p></details><details><summary>What is the difference between the Market and Bazaar?</summary><p>The Market is for eligible packs. The Bazaar is for individual Blooks that other players own.</p></details><details><summary>Can I win without spending money?</summary><p>Yes. Coins and gems are earned in Lootlet; claim rewards, fish, and play games to grow your balance.</p></details><details><summary>How do I disable falling coins?</summary><p>Open <Link to="settings">Settings</Link> and turn off Falling coins. Your preference is saved to your account.</p></details></Panel></>;
}
