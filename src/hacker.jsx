import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, Shield, Sparkles, Trophy, Zap, Lock, Check } from 'lucide-react';
import { DataError, Empty, Gate, Loading, Modal, PageTitle, Panel, Progress, Status, duration, useApp, useClock, useData, useLive } from './ui.jsx';

const SYMBOLS = [
  { color: '#ef4444', label: 'R' },
  { color: '#3b82f6', label: 'B' },
  { color: '#22c55e', label: 'G' },
  { color: '#eab308', label: 'Y' },
  { color: '#a855f7', label: 'P' },
  { color: '#f97316', label: 'O' },
];

function CodeSequence({ attack, onSubmit, timeLeft }) {
  const [phase, setPhase] = useState('show');
  const [input, setInput] = useState([]);
  const submitted = useCallback(onSubmit, [onSubmit]);

  useEffect(() => {
    if (phase === 'show') {
      const timer = setTimeout(() => setPhase('input'), 3000);
      return () => clearTimeout(timer);
    }
  }, [phase]);

  useEffect(() => {
    if (timeLeft <= 0) submitted({ sequence: input, timedOut: true });
  }, [timeLeft, input, submitted]);

  if (phase === 'show') {
    return <div className="hacker-game"><h3>Memorise the sequence!</h3><div className="seq-row">{attack.sequence.map((sym, i) => <div className="seq-orb" key={i} style={{ background: SYMBOLS[sym].color }} />)}</div><p className="muted">Reproduce it in 3s…</p></div>;
  }
  return <div className="hacker-game">
    <h3>Reproduce the sequence</h3>
    <div className="seq-input-row">{input.length > 0 ? input.map((sym, i) => <div className="seq-orb small" key={i} style={{ background: SYMBOLS[sym].color }} />) : <span className="muted">Tap the colours in order</span>}</div>
    <div className="seq-buttons">{SYMBOLS.map((sym, i) => <button type="button" key={i} className="seq-btn" style={{ background: sym.color }} onClick={() => setInput(prev => prev.length < attack.sequence.length ? [...prev, i] : prev)} aria-label={sym.label} />)}</div>
    <div className="button-row"><button className="button secondary small" type="button" onClick={() => setInput([])}>Clear</button><button className="button primary" type="button" disabled={input.length !== attack.sequence.length} onClick={() => submitted({ sequence: input })}>Submit</button></div>
  </div>;
}

function MemoryLock({ attack, onSubmit, timeLeft }) {
  const [phase, setPhase] = useState('show');
  const [input, setInput] = useState([]);
  const submitted = useCallback(onSubmit, [onSubmit]);

  useEffect(() => {
    if (phase === 'show') {
      const timer = setTimeout(() => setPhase('input'), 3000);
      return () => clearTimeout(timer);
    }
  }, [phase]);

  useEffect(() => {
    if (timeLeft <= 0) submitted({ combination: input, timedOut: true });
  }, [timeLeft, input, submitted]);

  if (phase === 'show') {
    return <div className="hacker-game"><h3>Memorise the combination!</h3><div className="combo-show">{attack.combination.join('  ')}</div><p className="muted">Enter it in 3s…</p></div>;
  }
  return <div className="hacker-game">
    <h3>Enter the combination</h3>
    <div className="combo-input">{input.length > 0 ? input.join(' ') : '_ _ _ _'}</div>
    <div className="num-pad">{Array.from({ length: 10 }, (_, i) => <button type="button" key={i} className="num-btn" onClick={() => setInput(prev => prev.length < attack.combination.length ? [...prev, i] : prev)}>{i}</button>)}</div>
    <div className="button-row"><button className="button secondary small" type="button" onClick={() => setInput([])}>Clear</button><button className="button primary" type="button" disabled={input.length !== attack.combination.length} onClick={() => submitted({ combination: input })}>Submit</button></div>
  </div>;
}

function SecurityMatch({ attack, onSubmit, timeLeft }) {
  const [tiles, setTiles] = useState(() => attack.layout.map((sym) => ({ symbol: sym, revealed: false, matched: false })));
  const [selected, setSelected] = useState([]);
  const [locked, setLocked] = useState(false);
  const submitted = useCallback(onSubmit, [onSubmit]);
  const matchedCount = tiles.filter(t => t.matched).length / 2;

  useEffect(() => {
    if (matchedCount >= attack.pairs) submitted({ completed: true });
  }, [matchedCount, attack.pairs, submitted]);

  useEffect(() => {
    if (timeLeft <= 0) submitted({ completed: false, timedOut: true });
  }, [timeLeft, submitted]);

  const handleClick = (index) => {
    if (locked || tiles[index].revealed || tiles[index].matched || selected.length >= 2) return;
    setTiles(prev => prev.map((t, i) => i === index ? { ...t, revealed: true } : t));
    const newSelected = [...selected, index];
    setSelected(newSelected);
    if (newSelected.length === 2) {
      setLocked(true);
      const [a, b] = newSelected;
      if (tiles[a].symbol === tiles[b].symbol) {
        setTimeout(() => {
          setTiles(prev => prev.map((t, i) => i === a || i === b ? { ...t, matched: true } : t));
          setSelected([]); setLocked(false);
        }, 500);
      } else {
        setTimeout(() => {
          setTiles(prev => prev.map((t, i) => i === a || i === b ? { ...t, revealed: false } : t));
          setSelected([]); setLocked(false);
        }, 800);
      }
    }
  };

  return <div className="hacker-game">
    <h3>Match all security pairs!</h3>
    <p className="muted">Matched: {matchedCount} / {attack.pairs}</p>
    <div className="match-grid">{tiles.map((tile, i) => <button type="button" key={i} className={`match-tile ${tile.revealed || tile.matched ? 'revealed' : ''} ${tile.matched ? 'matched' : ''}`} onClick={() => handleClick(i)}>{tile.revealed || tile.matched ? SYMBOLS[tile.symbol]?.label || '?' : <Lock size={18} />}</button>)}</div>
  </div>;
}

const MINIGAME_NAMES = { 'code-sequence': 'Code Sequence', 'memory-lock': 'Memory Lock', 'security-match': 'Security Match' };
const localDate = value => { if (!value) return ''; const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

export function HackerEvent() {
  const { player, owner, action, sessionLoading } = useApp();
  const { data, loading, error, reload } = useData('hacker', '', 5000, Boolean(player));
  const clock = useClock(1000);
  const [result, setResult] = useState(null);
  const [started, setStarted] = useState(false);
  const [stage, setStage] = useState(null);
  const [configOpen, setConfigOpen] = useState(false);
  const pendingAttack = data?.pendingAttack;
  const attackId = pendingAttack?.id;
  const attackRef = useRef(null);
  attackRef.current = pendingAttack;
  const busyRef = useRef(false);
  const stageIndexRef = useRef(0);

  useLive({ enabled: Boolean(player), receive: event => { if (event.kind === 'hacker-attack') reload(); } });

  useEffect(() => { setStarted(false); setStage(null); busyRef.current = false; }, [attackId]);

  const handleSubmit = useCallback(async (payload) => {
    const current = attackRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    const res = await action('hacker.attack.result', { id: current.id, stageIndex: stageIndexRef.current, ...payload }, { quiet: true, silent: true });
    busyRef.current = false;
    if (!res) { setStarted(false); setStage(null); reload(); return; }
    if (res.complete) { setResult(res); setStarted(false); setStage(null); reload(); }
    else { setStage(res.stage); reload(); }
  }, [action, reload]);

  if (sessionLoading || loading) return <Loading label="Loading Hacker Event…" />;
  if (!player) return <Gate title="Defend your vault" description="Sign in to participate in the Hacker Event." />;
  if (error) return <DataError error={error} retry={reload} />;

  const config = data?.config;
  const playerData = data?.player;
  const active = stage || pendingAttack;
  const stageIndex = active?.stageIndex ?? 0;
  stageIndexRef.current = stageIndex;
  const totalStages = active?.totalStages ?? 3;
  const remaining = active ? Math.max(0, active.expires - clock) : 0;
  const eventActive = config?.active && !config?.paused;
  const eventEnded = data?.eventEnded;
  const tiers = config?.tiers || [];
  const currentTier = tiers.find(tier => (playerData?.points ?? 0) >= tier.min && (playerData?.points ?? 0) <= tier.max);

  return <div className="hacker-page">
    <PageTitle icon={Shield} eyebrow="VAULT DEFENCE" title="Hacker Event" description="Hackers are trying to break into your vault. Clear three minigames to defend it and earn Hacker Points!" />

    <div className="hacker-stats-bar">
      <div className="hacker-stat"><Shield size={22} /><strong>{playerData?.points ?? 0}</strong><small>Hacker Points</small></div>
      <div className="hacker-stat"><Zap size={22} /><strong>{playerData?.credits ?? 0}</strong><small>Hacker Credits</small></div>
      <div className="hacker-stat"><Trophy size={22} /><strong>{playerData?.defended ?? 0}</strong><small>Defended</small></div>
      <div className="hacker-stat"><AlertTriangle size={22} /><strong>{playerData?.breached ?? 0}</strong><small>Breached</small></div>
    </div>

    <Panel className={`hacker-status ${eventActive ? 'active' : ''}`} title="Event Status" icon={eventActive ? Shield : Lock}>
      {eventEnded ? <Status value="Ended" /> : eventActive ? <Status value="Active" /> : config?.paused ? <Status value="Paused" /> : <Status value="Inactive" />}
      {eventActive && data?.nextAttack && <p className="muted small-text">Next attack in {duration(data.nextAttack - clock)}</p>}
      {eventEnded && <p className="muted small-text">The Hacker Event has ended. Your final Hacker Points and results are saved.</p>}
      {!eventActive && !eventEnded && <p className="muted small-text">The event is currently inactive. The owner can start it from the Owner Hub or below.</p>}
    </Panel>

    {eventEnded && !data?.claim && <Panel className="spaced" title="Final result" icon={Trophy}>
      <div className="row"><span>Your final Hacker Points</span><strong>{playerData?.points ?? 0}</strong></div>
      <div className="row"><span>Reward tier</span><strong>{currentTier?.name || 'None'}</strong></div>
      {data?.eligible ? <><p className="muted small-text">Claim {currentTier.coins} coins, {currentTier.gems} gems and {currentTier.credits} Hacker Credits.</p><button className="button primary" type="button" onClick={async () => { if (await action('hacker.claim')) reload(); }}>Claim reward</button></> : <p className="muted small-text">Take part in an attack before the event ends to earn a reward tier.</p>}
    </Panel>}

    {data?.claim && <Panel className="spaced" title="Reward collected" icon={Check}><p className="muted small-text">{data.claim.tier} · {data.claim.coins} coins · {data.claim.gems} gems · {data.claim.credits} Hacker Credits</p></Panel>}

    {pendingAttack && !started && <div className="hacker-alert"><AlertTriangle size={36} /><h2>VAULT UNDER ATTACK!</h2><p>A hacker is attempting to breach your vault. Clear all {totalStages} security minigames to defend it.</p><p className="muted small-text">Minigame {stageIndex + 1} of {totalStages}: {MINIGAME_NAMES[pendingAttack.type] || pendingAttack.type}</p><button type="button" className="button primary hacker-defend" onClick={() => setStarted(true)}><Shield size={18} /> Defend Vault</button></div>}

    {active && started && <Panel className="hacker-game-panel" title={`Defence: ${MINIGAME_NAMES[active.type] || 'Minigame'}`} icon={Shield}>
      <div className="hacker-timer"><Clock size={16} /> <span>{Math.ceil(remaining / 1000)}s remaining</span></div>
      <div className="hacker-progress"><span>Minigame {stageIndex + 1} of {totalStages}</span><Progress current={stageIndex} max={totalStages} colour="green" /></div>
      <div key={`${attackId}:${stageIndex}`}>
        {active.type === 'code-sequence' && <CodeSequence attack={active} onSubmit={handleSubmit} timeLeft={remaining} />}
        {active.type === 'memory-lock' && <MemoryLock attack={active} onSubmit={handleSubmit} timeLeft={remaining} />}
        {active.type === 'security-match' && <SecurityMatch attack={active} onSubmit={handleSubmit} timeLeft={remaining} />}
      </div>
    </Panel>}

    {result && <Modal title={result.success ? 'Vault Defended!' : 'Vault Breached!'} close={() => setResult(null)}><div className={`hacker-result ${result.success ? 'success' : 'breach'}`}><Shield size={48} /><p>{result.message}</p><strong className={result.success ? 'gain' : 'loss'}>{result.delta > 0 ? `+${result.delta}` : result.delta} Hacker Points · Total {result.points}</strong><button className="button primary" type="button" onClick={() => setResult(null)}>Continue</button></div></Modal>}

    <div className="columns spaced">
      <Panel title="Event Leaderboard" icon={Trophy}>
        {data?.leaderboard?.length ? data.leaderboard.slice(0, 20).map((entry, i) => <div className="row" key={entry.id}><span>{i + 1}. {entry.name}{entry.id === player.id ? ' (You)' : ''}</span><strong>{entry.points} pts</strong></div>) : <Empty compact icon={Trophy} title="No scores yet" description="Be the first to defend your vault!" />}
      </Panel>
      <Panel title="Reward Tiers" icon={Sparkles}>
        {tiers.map(tier => <div className={`reward-tier ${currentTier?.name === tier.name ? 'selected' : ''}`} key={tier.name}><div><strong>{tier.name}</strong><small>{tier.min}–{tier.max === 999999 ? '∞' : tier.max} Hacker Points</small></div><span>{tier.coins > 0 && `${tier.coins} coins`}{tier.gems > 0 && ` · ${tier.gems} gems`}{tier.credits > 0 && ` · ${tier.credits} credits`}</span></div>)}
      </Panel>
    </div>

    {owner && <Panel title="Owner Controls" icon={Shield}>
      <div className="button-row wrap">
        {!config?.active ? <button className="button primary" type="button" onClick={() => action('hacker.start')}>Start Event</button> : <>
          {config.paused ? <button className="button primary" type="button" onClick={() => action('hacker.resume')}>Resume Event</button> : <button className="button secondary" type="button" onClick={() => action('hacker.pause')}>Pause Event</button>}
          <button className="button danger" type="button" onClick={() => action('hacker.end')}>End Event</button>
          {!config.paused && <button className="button secondary" type="button" onClick={() => action('hacker.attack.now')}>Launch attack now</button>}
        </>}
        <button className="button secondary" type="button" onClick={() => setConfigOpen(true)}>Event settings</button>
      </div>
    </Panel>}

    {configOpen && <Modal title="Hacker Event settings" close={() => setConfigOpen(false)}><form className="form-stack" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); if (await action('hacker.config', { interval: form.get('interval'), ends: new Date(form.get('ends')).toISOString() })) setConfigOpen(false); }}><label>Minutes between attacks<input name="interval" type="number" min="5" max="1440" required defaultValue={config?.interval || 30} /></label><label>Event ends<input name="ends" type="datetime-local" required defaultValue={localDate(config?.ends)} /></label><button type="submit" className="button primary">Save settings</button></form></Modal>}
  </div>;
}
