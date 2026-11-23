import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, MapPin, Radio, ShieldAlert, Users, X } from 'lucide-react';
import {
  createLocationGroup,
  getParticipantLocationStatus,
  joinLocationGroup,
  leaveLocationGroup,
  MAX_GROUP_MEMBERS,
  revokeLocationInvitation,
  setMemberSharing
} from '../lib/locationGroups';

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function LocationSharingPanel({
  open,
  onClose,
  group,
  memberId,
  memberName,
  currentLocation,
  isLocationTracking,
  isGeolocationSupported,
  onStartLocationTracking,
  onGroupChange
}) {
  const [groupName, setGroupName] = useState('Dhaka trip');
  const [inviteCode, setInviteCode] = useState(() =>
    new URLSearchParams(window.location.search).get('joinGroup') || ''
  );
  const [displayName, setDisplayName] = useState(memberName);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const participant = useMemo(
    () => group?.members.find((member) => member.id === memberId) || null,
    [group, memberId]
  );
  const participants = group?.members || [];

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  useEffect(() => {
    if (currentLocation && group && participant?.sharing) {
      setError('');
    }
  }, [currentLocation, group, participant?.sharing]);

  if (!open) return null;

  const runAction = (action, successMessage) => {
    try {
      const nextGroup = action();
      onGroupChange(nextGroup);
      setError('');
      setNotice(successMessage);
    } catch (actionError) {
      setError(actionError.message || 'The action could not be completed.');
      setNotice('');
    }
  };

  const handleCreate = (event) => {
    event.preventDefault();
    runAction(() => createLocationGroup({
      name: groupName,
      memberId,
      memberName: displayName
    }), 'Group created. Sharing is off until you opt in.');
  };

  const handleJoin = (event) => {
    event.preventDefault();
    runAction(() => joinLocationGroup({
      inviteCode,
      memberId,
      memberName: displayName
    }), 'You joined the group. Your location is not being shared.');
  };

  const handleCopyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('joinGroup', group.inviteCode);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setNotice('Invitation link copied.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access was blocked. Copy this code instead: ' + group.inviteCode);
    }
  };

  const handleSharingToggle = () => {
    if (!participant.sharing && !isLocationTracking) onStartLocationTracking();
    runAction(() => setMemberSharing(group.id, memberId, !participant.sharing), participant.sharing
      ? 'Location sharing stopped and your last location was removed.'
      : 'Sharing enabled. A location is sent only after your device provides a GPS fix.');
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-sharing-title"
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-cyan-300" />
              <h2 id="location-sharing-title" className="text-lg font-bold text-white">Live location group</h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">Temporary foreground sharing · up to {MAX_GROUP_MEMBERS} participants</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location sharing"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Local prototype only — not secure or internet-connected
          </div>
          <p className="mt-1 text-amber-100/80">
            Group data syncs between tabs on this browser using local storage. There is no account system or backend authorization; do not use this with sensitive locations or real groups.
          </p>
        </div>

        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">{notice}</p>}

        {!group ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <form onSubmit={handleCreate} className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <h3 className="text-sm font-semibold text-white">Create a group</h3>
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-display-name">Your display name</label>
              <input
                id="sharing-display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                maxLength={40}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-group-name">Group name</label>
              <input
                id="sharing-group-name"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                required
                maxLength={48}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
              <button type="submit" className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500">
                Create temporary group
              </button>
              <p className="mt-2 text-[11px] text-slate-500">Expires in 2 hours. Invitation expires in 30 minutes.</p>
            </form>

            <form onSubmit={handleJoin} className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <h3 className="text-sm font-semibold text-white">Join a group</h3>
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-join-name">Your display name</label>
              <input
                id="sharing-join-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                maxLength={40}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-invite-code">Invitation code</label>
              <input
                id="sharing-invite-code"
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                required
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm uppercase tracking-wider text-white focus:border-emerald-400 focus:outline-none"
              />
              <button type="submit" className="mt-3 w-full rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/25">
                Join group
              </button>
              <p className="mt-2 text-[11px] text-slate-500">Joining never enables location sharing automatically.</p>
            </form>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <div>
                <p className="text-xs text-slate-400">Active group</p>
                <h3 className="mt-0.5 font-semibold text-white">{group.name}</h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  Ends {formatTime(group.expiresAt)} · {participants.length}/{MAX_GROUP_MEMBERS} members
                </p>
              </div>
              {group.inviteRevoked ? (
                <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">Invite revoked</span>
              ) : (
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy invite link'}
                </button>
              )}
              <div className="w-full rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs text-cyan-200">
                Invitation code: {group.inviteCode}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">Your location</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {participant?.sharing
                      ? currentLocation ? 'Sharing your latest device GPS fix.' : 'Sharing is on; waiting for a GPS fix.'
                      : 'Not shared. You control when your GPS position is sent.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isGeolocationSupported}
                  onClick={handleSharingToggle}
                  className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                    participant?.sharing
                      ? 'border border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                      : 'bg-cyan-600 text-white hover:bg-cyan-500'
                  }`}
                >
                  {participant?.sharing ? 'Stop sharing' : 'Start sharing'}
                </button>
              </div>
              {currentLocation && participant?.sharing && (
                <p className="mt-2 text-[11px] text-slate-500">
                  Last device fix {formatTime(currentLocation.lastUpdatedAt)} · accuracy ±{Math.round(currentLocation.accuracy || 0)} m
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Participants</h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Radio className="h-3 w-3 text-emerald-400" /> Synced across local tabs
                </span>
              </div>
              <ul className="space-y-2">
                {participants.map((member) => {
                  const status = getParticipantLocationStatus(member);
                  const isSelf = member.id === memberId;
                  return (
                    <li key={member.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-900 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${member.sharing ? 'bg-cyan-500/20 text-cyan-200' : 'bg-slate-700 text-slate-300'}`}>
                          {member.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-100">{member.name}{isSelf ? ' (you)' : ''}</p>
                          <p className="text-[10px] text-slate-500">
                            {status === 'live' ? `Live · updated ${formatTime(member.location.lastUpdatedAt)}` :
                              status === 'stale' ? 'Stale location' :
                                member.sharing ? 'Waiting for GPS fix' : 'Not sharing'}
                          </p>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] ${status === 'live' ? 'bg-emerald-500/15 text-emerald-300' : status === 'stale' ? 'bg-amber-500/15 text-amber-200' : 'bg-slate-800 text-slate-400'}`}>
                        {status === 'live' ? 'Live' : status === 'stale' ? 'Stale' : 'Waiting'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {group.creatorId === memberId && !group.inviteRevoked && (
                <button
                  type="button"
                  onClick={() => runAction(
                    () => revokeLocationInvitation(group.id, memberId),
                    'Invitation revoked. Existing members remain in the group.'
                  )}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/10"
                >
                  <Link2 className="h-3.5 w-3.5" /> Revoke invite
                </button>
              )}
              <button
                type="button"
                onClick={() => runAction(
                  () => leaveLocationGroup(group.id, memberId),
                  group.creatorId === memberId ? 'Group ended and its local data was removed.' : 'You left the group.'
                )}
                className="rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                {group.creatorId === memberId ? 'End group' : 'Leave group'}
              </button>
            </div>

            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              Browser GPS may stop when a device locks or suspends this page. Group records expire after 2 hours; no server retains locations.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
