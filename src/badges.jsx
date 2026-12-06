import { useState } from 'react';
import { BadgeCheck, Crown, Gem, Heart, Lock, Palette, Shield, Sparkles, Trophy, Zap } from 'lucide-react';
import { badges } from './rules.js';
import { DataError, Empty, Gate, Loading, Modal, PageTitle, Panel, Status, useApp, useData } from './ui.jsx';

const ICONS = { Crown, Palette, Heart, BadgeCheck, Shield, Gem, Trophy, Sparkles, Zap, Lock };

export function BadgesPage() {
  const { player, sessionLoading } = useApp();
  const { data, loading, error, reload } = useData('badges', '', 0, Boolean(player));
  const [detail, setDetail] = useState(null);

  if (sessionLoading || loading) return <Loading label="Loading badges…" />;
  if (!player) return <Gate title="Earn your badges" description="Sign in to view and collect badges." />;
  if (error) return <DataError error={error} retry={reload} />;

  const earned = new Set(data?.earned || []);
  const badgeList = data?.badges || badges;
  const earnedCount = badgeList.filter(b => earned.has(b.id)).length;

  return <>
    <PageTitle icon={Crown} eyebrow="ACHIEVEMENTS" title="Badges" description="Collect badges to show off your achievements across Lootlet." />
    <div className="badge-summary"><Sparkles size={18} /> <strong>{earnedCount}</strong> of <strong>{badgeList.length}</strong> badges earned</div>
    <div className="badge-grid">
      {badgeList.map(badge => {
        const Icon = ICONS[badge.icon] || Lock;
        const isEarned = earned.has(badge.id);
        return <button type="button" key={badge.id} className={`badge-item ${isEarned ? 'earned' : 'locked'}`} onClick={() => setDetail(badge)}>
          <div className="badge-icon" style={{ '--badge-color': badge.color }}><Icon size={32} /></div>
          <strong>{badge.name}</strong>
          <span>{isEarned ? 'Earned' : 'Locked'}</span>
        </button>;
      })}
    </div>
    {detail && <Modal title={detail.name} close={() => setDetail(null)}>
      <div className="badge-detail">
        <div className="badge-icon large" style={{ '--badge-color': detail.color }}>{(() => { const Icon = ICONS[detail.icon] || Lock; return <Icon size={52} />; })()}</div>
        <p>{detail.description}</p>
        <Status value={earned.has(detail.id) ? 'Earned' : 'Not earned'} />
      </div>
    </Modal>}
  </>;
}

export function BadgeStrip({ badgeIds }) {
  if (!badgeIds?.length) return null;
  return <span className="badge-strip">{badgeIds.map(id => { const badge = badges.find(b => b.id === id); if (!badge) return null; const Icon = ICONS[badge.icon] || Lock; return <span key={id} className="badge-mini" style={{ '--badge-color': badge.color }} title={badge.name}><Icon size={13} /></span>; })}</span>;
}
