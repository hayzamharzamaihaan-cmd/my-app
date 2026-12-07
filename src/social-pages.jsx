import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, AtSign, Ban, Bot, Check, CornerUpLeft, Crown, Flag, Gem, Hash, MessageCircle, Plus, Send, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { channels } from './rules.js';
import { DataError, date, Empty, Gate, Image, Link, Loading, Modal, PageTitle, Panel, PlayerSearch, Price, Rarity, Status, time, useApp, useData, useLive } from './ui.jsx';

export function Trade() {
  const { player, sessionLoading, action } = useApp();
  const { data, loading, error, reload } = useData('trade', '', 4000, Boolean(player));
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(null);
  const [offer, setOffer] = useState([]);
  const [tab, setTab] = useState('Active');
  const trades = (data?.trades ?? []).filter(row => tab === 'Active' ? ['pending', 'active'].includes(row.status) : !['pending', 'active'].includes(row.status));
  const items = data?.collection?.groups.flatMap(group => group.items).filter(item => item.quantity > 0) ?? [];
  const update = (row, mode, extra = {}) => action('trade.update', { id: row.id, mode, ...extra });
  return <><PageTitle icon={ArrowLeftRight} title="Trade" description="Swap Blooks directly with another player. Both sides must confirm before anything moves." action={player && <button type="button" className="button primary" onClick={() => setShow(true)}><Plus size={17} /> New trade</button>} />{sessionLoading || loading ? <Loading /> : !player ? <Gate title="Trade with other collectors" /> : error ? <DataError error={error} retry={reload} /> : <Panel title="Your trade desk" icon={ArrowLeftRight}><div className="tab-row">{['Active', 'History'].map(value => <button key={value} type="button" className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{value}</button>)}</div>{trades.length ? trades.map(row => {
    const mine = row.owner === player.id;
    const peer = data.people[mine ? row.related : row.owner];
    const left = row.data[mine ? 'offer' : 'ask'];
    const right = row.data[mine ? 'ask' : 'offer'];
    return <div className="trade-card" key={row.id}><div className="row"><div><strong>{peer?.name || 'Collector'}</strong><small>{date(row.created)}</small></div><Status value={row.status} /></div><div className="trade-sides">{[[left, 'Your offer'], [right, 'Their offer']].map(([entries, title]) => <div key={title}><h3>{title}</h3>{entries.length ? <div className="tag-list">{entries.map(id => <span key={id} className="trade-item"><Image id={data.items[id]?.art} />{data.items[id]?.name || 'Blook'}</span>)}</div> : <p className="muted">No Blooks added</p>}</div>)}</div><div className="button-row wrap">{row.status === 'pending' && !mine && <><button className="button primary small" onClick={() => update(row, 'accept')}>Accept</button><button className="button secondary small" onClick={() => update(row, 'decline')}>Decline</button></>}{row.status === 'active' && <><button className="button secondary small" onClick={() => { setEditing(row); setOffer(left); }}>Edit offer</button><button className="button primary small" disabled={!left.length || !right.length || row.data.confirmed.includes(player.id)} onClick={() => update(row, 'confirm', { version: row.updated, offerVersion: JSON.stringify([row.data.offer, row.data.ask]) })}>{row.data.confirmed.includes(player.id) ? 'Confirmed' : 'Confirm trade'}</button></>}{['pending', 'active'].includes(row.status) && <button className="button secondary small" onClick={() => update(row, 'cancel')}>Cancel</button>}</div></div>;
  }) : <Empty icon={ArrowLeftRight} title={tab === 'Active' ? 'No active trades' : 'No trade history'} description="Search for another collector to send a trade request." />}</Panel>}
  {show && <Modal title="Send a trade request" close={() => setShow(false)}><PlayerSearch label="Request trade" onPick={async person => { if (await action('trade.request', { id: person.id })) setShow(false); }} /></Modal>}
  {editing && <Modal title="Your offer" close={() => setEditing(null)}><p>Updating your offer resets both confirmations.</p>{items.length ? <div className="offer-options">{items.map(item => <label className="row check" key={item.id}><input type="checkbox" checked={offer.includes(item.id)} onChange={event => setOffer(old => event.target.checked ? [...old, item.id] : old.filter(id => id !== item.id))} /><Image id={item.art} /><strong>{item.name}</strong><Rarity value={item.rarity} /></label>)}</div> : <Empty compact title="You have no owned Blooks" />}<button className="button primary spaced" onClick={async () => { if (await update(editing, 'offer', { items: offer })) setEditing(null); }}>Save offer</button></Modal>}</>;
}

function MessageBody({ text, people }) {
  const names = new Set(Object.values(people || {}).map(person => person?.name?.toLowerCase()).filter(Boolean));
  if (!text.includes('@') || !names.size) return <p>{text}</p>;
  return <p>{text.split(/(@[A-Za-z0-9_]+)/g).map((token, index) => token.startsWith('@') && names.has(token.slice(1).toLowerCase()) ? <mark className="mention" key={index}>{token}</mark> : token)}</p>;
}

export function Chat({ embeddedRoom = '', compact = false }) {
  const { player, sessionLoading, action, route, navigate } = useApp();
  const [room, setRoom] = useState(embeddedRoom || (route.search.get('clan') ? `clan:${route.search.get('clan')}` : route.search.has('bot') && player ? `bot:${player.id}` : 'global:general'));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [friends, setFriends] = useState(false);
  const [report, setReport] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const log = useRef(null);
  const readable = useRef('');
  const { data, error, reload } = useData('chat', `room=${encodeURIComponent(room)}`, 7000, Boolean(player));
  const bot = room.startsWith('bot:');
  const { connected } = useLive({ enabled: Boolean(player) && !bot, watch: { kind: 'watch', room }, receive: event => { if (event.kind === 'chat') reload(); } });
  useEffect(() => { setReplyTo(null); }, [room]);
  const last = data?.messages.at(-1)?.id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    if (last && !bot && readable.current !== `${room}:${last}`) {
      readable.current = `${room}:${last}`;
      action('chat.read', { room }, { quiet: true, silent: true });
    }
  }, [last, room, bot, action]);
  async function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    if (text.toLowerCase() === '/help') { setHelp(true); setDraft(''); return; }
    const command = /^\/ai(?:\s+|$)/i.test(text);
    if (command && !text.replace(/^\/ai\s*/i, '').trim()) { setHelp(true); return; }
    setBusy(true);
    if (command || bot) {
      if (!compact) setRoom(`bot:${player.id}`);
      if (await action('bot.ask', { text: command ? text.replace(/^\/ai\s*/i, '') : text })) { setDraft(''); if (compact) navigate('chat', '', 'bot=1'); }
    } else if (await action('chat.send', { room, text, reply: replyTo?.id })) { setDraft(''); setReplyTo(null); }
    setBusy(false);
  }
  const people = data?.people ?? {};
  const accepted = data?.friends?.filter(row => row.status === 'accepted') ?? [];
  const roomTitle = bot ? 'Lootlet Bot' : room.startsWith('friend:') ? people[accepted.find(row => `friend:${row.id}` === room)?.owner === player?.id ? accepted.find(row => `friend:${row.id}` === room)?.related : accepted.find(row => `friend:${row.id}` === room)?.owner]?.name ?? 'Private message' : room.startsWith('clan:') ? 'Clan chat' : compact ? 'Island chat' : room.split(':')[1];
  const requests = data?.friends?.filter(row => row.status === 'pending') ?? [];
  return <>{!compact && <PageTitle icon={MessageCircle} title="Chat" description="Meet collectors, talk with your clan, or ask Lootlet Bot for help." action={player && <button className="button secondary" onClick={() => setFriends(true)}><UserPlus size={17} /> Friends</button>} />}{sessionLoading ? <Loading /> : !player ? <Gate title="Join the conversation" /> : <div className={`chat-layout ${compact ? 'chat-compact' : ''}`}>
    {!compact && <Panel className="rooms"><h3>GLOBAL CHANNELS</h3>{channels.map(channel => <button type="button" key={channel} className={`chat-room ${room === `global:${channel}` ? 'selected' : ''}`} onClick={() => setRoom(`global:${channel}`)}><Hash size={16} /> {channel}{data?.unread?.[`global:${channel}`] && room !== `global:${channel}` && <i />}</button>)}
    <h3>PRIVATE</h3><button type="button" className={`chat-room ${bot ? 'selected' : ''}`} onClick={() => setRoom(`bot:${player.id}`)}><img src="/img/mascot.svg" alt="" /> Lootlet Bot <span className="pill bot-pill">BOT</span></button>
    {accepted.map(row => { const id = row.owner === player.id ? row.related : row.owner; const person = people[id]; return <button type="button" key={row.id} className={`chat-room ${room === `friend:${row.id}` ? 'selected' : ''}`} onClick={() => setRoom(`friend:${row.id}`)}><span className={`presence ${person?.seen && Date.now() - Date.parse(person.seen) < 5 * 60_000 ? 'online' : ''}`} /> {person?.name || 'Friend'}{data.unread?.[`friend:${row.id}`] && room !== `friend:${row.id}` && <i />}</button>; })}
    {data?.clan && <><h3>CLAN</h3><button className={`chat-room ${room === `clan:${data.clan}` ? 'selected' : ''}`} onClick={() => setRoom(`clan:${data.clan}`)}><Shield size={16} /> Clan chat</button></>}</Panel>}
    <Panel className="chat-main"><div className="chat-head"><div>{bot ? <img src="/img/mascot.svg" alt="" /> : <Hash size={20} />}<strong>{roomTitle}</strong>{bot && <span className="pill bot-pill"><Check size={11} /> BOT</span>}</div>{bot ? <button className="button secondary small" disabled={busy || !data?.messages.length} onClick={() => action('bot.clear')}>Clear conversation</button> : <span className="chat-live"><span className={`presence ${connected ? 'online' : ''}`} />{connected ? 'Live' : 'Reconnecting'}</span>}</div>
    <div aria-live="polite" className="chat-log" ref={log}>{error ? <DataError error={error} retry={reload} /> : !data ? <Loading /> : data.messages.length ? data.messages.map(msg => <article key={msg.id} className={`message ${msg.role === 'bot' ? 'bot-message' : ''}`}>
      {msg.role === 'bot' ? <img className="message-avatar" src="/img/mascot.svg" alt="" /> : people[msg.owner]?.art ? <Image id={people[msg.owner].art} className="message-avatar" /> : <span className="message-avatar initial">{people[msg.owner]?.name?.slice(0, 1).toUpperCase() || '?'}</span>}
      <div><div className="message-meta"><strong>{msg.role === 'bot' ? 'Lootlet Bot' : people[msg.owner]?.name || 'Collector'}</strong>{msg.role === 'bot' && <span className="pill bot-pill">BOT</span>}<time>{time(msg.created)}</time></div>{msg.replyTo && data.replies?.[msg.replyTo] && <div className="reply-quote"><strong>{people[data.replies[msg.replyTo].owner]?.name || 'Collector'}</strong> {data.replies[msg.replyTo].body.slice(0, 90)}</div>}<MessageBody text={msg.body} people={people} /></div>
      {msg.owner !== player.id && !bot && <div className="message-actions"><button type="button" className="icon-button" aria-label="Reply to message" onClick={() => setReplyTo(msg)}><CornerUpLeft size={14} /></button><button type="button" className="icon-button" aria-label="Report message" onClick={() => setReport(msg)}><Flag size={14} /></button><button type="button" className="icon-button" aria-label="Block sender" onClick={async () => { if (await action('chat.block', { id: msg.owner }) && room.startsWith('friend:')) setRoom('global:general'); }}><Ban size={14} /></button>{data.canModerate && <button type="button" className="icon-button" aria-label="Moderate message" onClick={() => action('chat.remove', { id: msg.id })}><Trash2 size={14} /></button>}</div>}
    </article>) : <Empty compact icon={bot ? Bot : MessageCircle} title={bot ? 'Start a private conversation' : 'No messages yet'} description={bot ? 'Ask about anything in Lootlet. Only you can read these messages.' : 'Say hello to this channel.'} />}{busy && bot && <p className="typing">Lootlet Bot is typing…</p>}</div>
    {replyTo && <div className="reply-banner"><span>Replying to <strong>{people[replyTo.owner]?.name || 'Collector'}</strong></span><button type="button" className="icon-button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><X size={14} /></button></div>}
    <form className="chat-compose" onSubmit={submit}><input maxLength={bot ? 600 : 500} placeholder={bot ? 'Ask Lootlet Bot…' : `Message ${roomTitle}…`} aria-label="Message" value={draft} onChange={event => setDraft(event.target.value)} /><button className="button primary" aria-label="Send message" disabled={!draft.trim() || busy} type="submit"><Send size={17} /></button></form>{!compact && <div className="chat-hint"><button type="button" className="plain" onClick={() => setHelp(true)}>/help</button> for commands · <button type="button" className="plain" onClick={() => setRoom(`bot:${player.id}`)}>/ai</button> for private bot chat</div>}</Panel>
  </div>}
  {help && <Modal title="Chat commands" close={() => setHelp(false)}><div className="row"><strong>/ai [message]</strong><span>Ask Lootlet Bot privately.</span></div><div className="row"><strong>/help</strong><span>Show available commands.</span></div></Modal>}
  {friends && <Modal title="Friends and requests" close={() => setFriends(false)}><PlayerSearch label="Add friend" onPick={person => action('friend.request', { id: person.id })} />{requests.map(row => <div className="row" key={row.id}><strong>{people[row.owner === player.id ? row.related : row.owner]?.name}</strong>{row.related === player.id ? <div className="button-row"><button className="button primary small" onClick={() => action('friend.respond', { id: row.id, status: 'accepted' })}>Accept</button><button className="button secondary small" onClick={() => action('friend.respond', { id: row.id, status: 'declined' })}>Decline</button></div> : <Status value="Pending" />}</div>)}{accepted.map(row => <div className="row" key={row.id}><strong>{people[row.owner === player.id ? row.related : row.owner]?.name}</strong><button className="button secondary small" onClick={async () => { if (await action('friend.respond', { id: row.id, status: 'removed' }) && room === `friend:${row.id}`) setRoom('global:general'); }}>Remove friend</button></div>)}{data?.blocks?.map(row => <div className="row" key={row.id}><strong>{people[row.related]?.name}</strong><button className="button secondary small" onClick={() => action('chat.block', { id: row.related })}>Unblock</button></div>)}</Modal>}
  {report && <Modal title="Report message" close={() => setReport(null)}><form className="form-stack" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); if (await action('chat.report', { id: report.id, reason: form.get('reason') })) setReport(null); }}><p>Moderators will review the reported message.</p><label>Reason<textarea name="reason" maxLength={250} placeholder="Describe why you are reporting this message" /></label><button type="submit" className="button primary">Send report</button></form></Modal>}</>;
}

const emblems = ['shield', 'crown', 'flame', 'gem'];
export function Clans() {
  const { player, action, showAuth, navigate } = useApp();
  const { data, loading, error, reload } = useData('clans', '', 9000);
  const [show, setShow] = useState('');
  const [view, setView] = useState(null);
  const clan = data?.clans.find(row => row.id === data.member?.related);
  const member = data?.member;
  const lead = ['Leader', 'Co-leader'].includes(member?.data.role);
  const officer = lead || member?.data.role === 'Officer';
  const available = (data?.clans ?? []).filter(row => clan?.id !== row.id).sort((left, right) => right.data.xp - left.data.xp);
  function clanForm(edit) {
    return <form className="form-stack" onSubmit={async event => { event.preventDefault(); const values = new FormData(event.currentTarget); const payload = { name: values.get('name'), description: values.get('description'), emblem: values.get('emblem'), open: values.has('open') }; if (await action(edit ? 'clan.manage' : 'clan.create', { ...payload, mode: 'settings' })) setShow(''); }}>
      {!edit && <label>Clan name<input name="name" maxLength={32} required /></label>}<label>Clan description<textarea name="description" maxLength={350} defaultValue={edit ? clan.data.description : ''} /></label><label>Emblem<select name="emblem" defaultValue={edit ? clan.data.emblem : 'shield'}>{emblems.map(emblem => <option key={emblem}>{emblem}</option>)}</select></label><label className="check"><input type="checkbox" name="open" defaultChecked={edit ? clan.data.open : true} /> Open membership (otherwise requires approval)</label><button type="submit" className="button primary">{edit ? 'Save clan settings' : 'Found clan · 10 gems'}</button></form>;
  }
  return <><PageTitle icon={Shield} title="Clans" description="Find your crew, earn clan XP together, and compete for a place on the rankings." action={!member && <button className="button primary" onClick={() => player ? setShow('create') : showAuth('login')}><Plus size={17} /> Create clan</button>} />{loading ? <Loading /> : error ? <DataError error={error} retry={reload} /> : <>
    {clan && <Panel className="spaced" title={clan.data.name} icon={Shield} action={<Status value={member.data.role} />}><p>{clan.data.description}</p><div className="tag-list"><Status value={`Tier ${clan.data.tier}`} /><Status value={`${clan.data.xp} XP`} /><Status value={`${data.members.filter(row => row.status === 'active').length}/${clan.data.capacity} members`} /></div><div className="button-row spaced wrap"><button className="button primary" onClick={() => navigate('chat', '', `clan=${encodeURIComponent(clan.id)}`)}><MessageCircle size={16} /> Clan chat</button>{officer && <button className="button secondary" onClick={() => setShow('invite')}>Invite player</button>}{lead && <><button className="button secondary" onClick={() => setShow('edit')}>Clan settings</button><button className="button secondary" disabled={clan.data.capacity >= 48} onClick={() => action('clan.manage', { mode: 'upgrade' })}><Gem size={16} /> Upgrade · 10 gems</button></>}<button className="button secondary" onClick={() => setShow('leave')}>Leave clan</button></div><div className="row"><span>Clan mission · Earn {((clan.data.milestones || 0) + 1) * 100} clan XP</span><button className="button secondary small" disabled={clan.data.xp < ((clan.data.milestones || 0) + 1) * 100} onClick={() => action('clan.manage', { mode: 'mission' })}>Claim team reward</button></div>{data.members.filter(row => row.status === 'active' || officer).map(row => <div className="row" key={row.id}><strong>{data.people[row.owner]?.name || 'Collector'}</strong>{row.status === 'pending' ? <div className="button-row"><button className="button primary small" onClick={() => action('clan.respond', { id: row.id, accept: true })}>Accept</button><button className="button secondary small" onClick={() => action('clan.respond', { id: row.id, accept: false })}>Decline</button></div> : row.owner !== player.id && lead && row.data.role !== 'Leader' && (member.data.role === 'Leader' || row.data.role !== 'Co-leader') ? <div className="button-row"><select aria-label="Clan member role" value={row.data.role} onChange={event => action('clan.manage', { mode: 'role', id: row.id, role: event.target.value })}>{(member.data.role === 'Leader' ? ['Member', 'Officer', 'Co-leader'] : ['Member', 'Officer']).map(role => <option key={role}>{role}</option>)}</select><button className="button secondary small" onClick={() => action('clan.manage', { mode: 'remove', id: row.id })}>Remove</button></div> : <Status value={row.data.role} />}</div>)}</Panel>}
    {data?.requests.length > 0 && <Panel className="spaced" title="Your requests and invitations" icon={UserPlus}>{data.requests.map(row => <div className="row" key={row.id}><strong>{data.clans.find(item => item.id === row.related)?.data.name || 'Clan'}</strong>{row.status === 'invited' ? <div className="button-row"><button className="button primary small" onClick={() => action('clan.respond', { id: row.id, accept: true })}>Join</button><button className="button secondary small" onClick={() => action('clan.respond', { id: row.id, accept: false })}>Decline</button></div> : <Status value="Pending" />}</div>)}</Panel>}
    <Panel title="Discover clans" icon={Users}>{available.length ? <div className="card-grid">{available.map(row => <article className="item-card" key={row.id}><div className="item-cover">{row.data.emblem === 'crown' ? <Crown size={37} /> : row.data.emblem === 'gem' ? <Gem size={37} /> : <Shield size={37} />}</div><div className="item-body"><h3>{row.data.name}</h3><p>{row.data.description || 'No description.'}</p><button className="button secondary small" onClick={() => setView(row)}>View clan</button></div></article>)}</div> : <Empty icon={Shield} title="No other clans to show" description="Create a clan to start recruiting members." />}</Panel></>}
    {show && <Modal title={{ create: 'Create a clan', edit: 'Clan settings', invite: 'Invite a player', leave: 'Leave this clan?' }[show]} close={() => setShow('')}>{show === 'create' || show === 'edit' ? clanForm(show === 'edit') : show === 'invite' ? <PlayerSearch label="Invite" onPick={async person => { if (await action('clan.invite', { id: person.id })) setShow(''); }} /> : <div className="button-row"><button className="button danger" onClick={async () => { if (await action('clan.manage', { mode: 'leave' })) setShow(''); }}>Leave clan</button><button className="button secondary" onClick={() => setShow('')}>Stay</button></div>}</Modal>}
    {view && <Modal title={view.data.name} close={() => setView(null)}><p>{view.data.description || 'No description.'}</p><div className="row"><span>Clan leader</span><strong>{data.people[view.owner]?.name}</strong></div><div className="row"><span>Clan XP</span><strong>{view.data.xp}</strong></div><button className="button primary spaced" disabled={Boolean(member)} onClick={async () => { if (await action('clan.request', { id: view.id })) setView(null); }}>{view.data.open ? 'Join clan' : 'Request membership'}</button></Modal>}
  </>;
}
