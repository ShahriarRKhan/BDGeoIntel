import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Link2, LogOut, MapPin, Radio, ShieldAlert, Users, X } from 'lucide-react';
import {
  createLocationGroup,
  createLocationInvitation,
  endLocationGroup,
  getLocationGroup,
  getLocationUser,
  joinLocationGroup,
  leaveLocationGroup,
  LOCATION_ACCESS_TOKEN_KEY,
  loginLocationUser,
  publishLocation,
  registerLocationUser,
  revokeLocationInvitation,
  setLocationSharing,
  subscribeLocationGroup
} from '../lib/locationGroupsApi';
import { createLatestOnlyQueue } from '../lib/latestOnlyQueue';

const GROUP_KEY = 'bd-geointel-active-location-group-v1';
const MAX_GROUP_MEMBERS = 5;

function getInvitationFromUrl() {
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  return hashParams.get('joinGroup') ||
    new URLSearchParams(window.location.search).get('joinGroup') || '';
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function LocationSharingPanel({
  open,
  onClose,
  group,
  memberName,
  currentLocation,
  locationStatus,
  isLocationTracking,
  isGeolocationSupported,
  onStartLocationTracking,
  onStopLocationTracking,
  onGroupChange,
  onUserChange,
  externalNotice
}) {
  const [token, setToken] = useState(() => sessionStorage.getItem(LOCATION_ACCESS_TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [groupId, setGroupId] = useState(() => sessionStorage.getItem(GROUP_KEY) || '');
  const [groupName, setGroupName] = useState('Dhaka trip');
  const [inviteCode, setInviteCode] = useState(getInvitationFromUrl);
  const [displayName, setDisplayName] = useState(memberName || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authLoading, setAuthLoading] = useState(Boolean(token));
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const pollInFlight = useRef(false);
  const locationPublisher = useRef(null);
  const groupRef = useRef(group);
  groupRef.current = group;
  const participant = useMemo(
    () => group?.members.find((member) => member.user_id === user?.id) || null,
    [group, user]
  );
  const participants = group?.members || [];

  const syncGroup = useCallback((nextGroup, { allowSameRevision = false } = {}) => {
    if (!nextGroup) {
      sessionStorage.removeItem(GROUP_KEY);
      groupRef.current = null;
      onGroupChange(null);
      return null;
    }
    const currentGroup = groupRef.current;
    if (currentGroup?.id === nextGroup.id && Number.isInteger(currentGroup.revision)) {
      if (nextGroup.revision < currentGroup.revision ||
        (!allowSameRevision && nextGroup.revision === currentGroup.revision)) {
        return currentGroup;
      }
    }
    groupRef.current = nextGroup;
    onGroupChange(nextGroup);
    return nextGroup;
  }, [onGroupChange]);

  const acceptGroup = (nextGroup, nextInviteCode = '') => {
    if (!nextGroup) {
      setGroupId('');
      setInviteCode('');
      syncGroup(null);
      return;
    }
    sessionStorage.setItem(GROUP_KEY, nextGroup.id);
    setGroupId(nextGroup.id);
    const acceptedGroup = syncGroup(nextGroup);
    setInviteCode(nextInviteCode || (
      acceptedGroup.id === groupId && !acceptedGroup.invitation_revoked ? inviteCode : ''
    ));
  };

  useEffect(() => {
    if (!token) {
      setAuthLoading(false);
      setUser(null);
      return undefined;
    }
    let active = true;
    setAuthLoading(true);
    getLocationUser(token)
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
          onUserChange(currentUser);
          setDisplayName(currentUser.display_name);
          setError('');
        }
      })
      .catch((authError) => {
        if (!active) return;
        sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
        sessionStorage.removeItem(GROUP_KEY);
        setToken('');
        setGroupId('');
        setUser(null);
        setAuthMode('login');
        onUserChange(null);
        syncGroup(null);
        setError(authError.message);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => { active = false; };
  }, [token, onUserChange, syncGroup]);

  useEffect(() => {
    if (!token || !user || !groupId) return undefined;
    let active = true;
    getLocationGroup(token, groupId)
      .then((loadedGroup) => {
        if (active) syncGroup(loadedGroup, { allowSameRevision: true });
      })
      .catch((loadError) => {
        if (!active) return;
        if (loadError.message.includes('unavailable')) {
          sessionStorage.removeItem(GROUP_KEY);
          setGroupId('');
          syncGroup(null);
        }
        setError(loadError.message);
      });
    return () => { active = false; };
  }, [token, user, groupId, syncGroup]);

  useEffect(() => {
    if (!token || !groupId) return undefined;
    const refresh = async () => {
      if (pollInFlight.current) return;
      pollInFlight.current = true;
      try {
        const latestGroup = await getLocationGroup(token, groupId);
        syncGroup(latestGroup, { allowSameRevision: true });
      } catch (refreshError) {
        setError(refreshError.message);
      } finally {
        pollInFlight.current = false;
      }
    };
    const intervalId = window.setInterval(refresh, 30000);
    return () => window.clearInterval(intervalId);
  }, [token, groupId, syncGroup]);

  useEffect(() => {
    if (!token || !groupId) return undefined;
    return subscribeLocationGroup(
      token,
      groupId,
      (nextGroup) => {
        if (!nextGroup) {
          setGroupId('');
          setInviteCode('');
          syncGroup(null);
          setNotice('The group ended.');
          return;
        }
        syncGroup(nextGroup);
      },
      (status) => {
        setRealtimeStatus(status);
        if (status === 'unauthorized') {
          sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
          setToken('');
          setUser(null);
          onUserChange(null);
          setGroupId('');
          syncGroup(null);
          setError('Your sharing session expired. Sign in again.');
        } else if (status === 'removed' || status === 'unavailable') {
          setGroupId('');
          syncGroup(null);
          setError(status === 'removed'
            ? 'Your group membership was removed.'
            : 'This location group has expired or ended.');
        } else if (status === 'connected') {
          setError('');
        }
      }
    );
  }, [token, groupId, syncGroup, onUserChange]);

  useEffect(() => {
    if (!token || !group?.id || !participant?.sharing) return undefined;
    const queue = createLatestOnlyQueue(
      (location) => publishLocation(token, group.id, location).then(syncGroup),
      (publishError) => setError(publishError.message)
    );
    locationPublisher.current = queue;
    return () => {
      queue.stop();
      if (locationPublisher.current === queue) locationPublisher.current = null;
    };
  }, [token, group?.id, participant?.sharing, syncGroup]);

  useEffect(() => {
    if (currentLocation && locationStatus === 'tracking') {
      locationPublisher.current?.enqueue(currentLocation);
    }
  }, [locationStatus, currentLocation?.latitude, currentLocation?.longitude, currentLocation?.lastUpdatedAt]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;

  const runAction = async (action, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextGroup = await action();
      if (nextGroup?.id) {
        acceptGroup(
          nextGroup,
          nextGroup.invitation_code ||
            (!nextGroup.invitation_revoked && nextGroup.id === groupId ? inviteCode : '')
        );
      }
      else acceptGroup(null);
      setNotice(successMessage);
    } catch (actionError) {
      setError(actionError.message || 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthenticate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (authMode === 'register') {
        await registerLocationUser({ email, displayName, password });
      }
      const auth = await loginLocationUser({ email, password });
      sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, auth.access_token);
      setToken(auth.access_token);
      const currentUser = await getLocationUser(auth.access_token);
      setUser(currentUser);
      onUserChange(currentUser);
      setPassword('');
      setNotice(authMode === 'register' ? 'Account created and signed in.' : 'Signed in.');
    } catch (authError) {
      setError(authError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (event) => {
    event.preventDefault();
    runAction(
      () => createLocationGroup(token, groupName),
      'Group created. Sharing remains off until you opt in.'
    );
  };

  const clearInviteFromUrl = () => {
    const url = new URL(window.location.href);
    if (url.hash) {
      const hashParams = new URLSearchParams(url.hash.slice(1));
      hashParams.delete('joinGroup');
      url.hash = hashParams.toString();
    }
    url.searchParams.delete('joinGroup');
    window.history.replaceState(null, '', url);
  };

  const handleJoin = (event) => {
    event.preventDefault();
    runAction(async () => {
      const joined = await joinLocationGroup(token, inviteCode.trim());
      clearInviteFromUrl();
      return joined;
    }, 'You joined the group. Your location is not being shared.');
  };

  const handleInvitation = () => {
    runAction(
      () => createLocationInvitation(token, group.id),
      'New invitation created. The previous invitation no longer works.'
    );
  };

  const handleCopyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('joinGroup');
    const params = new URLSearchParams(url.hash.slice(1));
    params.set('joinGroup', inviteCode);
    url.hash = params.toString();
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setNotice('Invitation link copied. It expires in 30 minutes.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access was blocked. Use the invitation code shown below.');
    }
  };

  const handleSharingToggle = () => {
    const enabling = !participant?.sharing;
    if (enabling && !isLocationTracking) onStartLocationTracking();
    runAction(async () => {
      const updated = await setLocationSharing(token, group.id, enabling);
      if (!enabling) onStopLocationTracking();
      return updated;
    }, enabling
      ? 'Sharing enabled. Your device sends a fix only after you opt in.'
      : 'Location sharing stopped and your last location was removed.');
  };

  const handleLeave = () => {
    runAction(
      async () => {
        if (participant?.sharing) await setLocationSharing(token, group.id, false);
        onStopLocationTracking();
        return user?.id === group.creator_id
          ? endLocationGroup(token, group.id)
          : leaveLocationGroup(token, group.id);
      },
      user?.id === group.creator_id ? 'Group ended and its data was removed.' : 'You left the group.'
    );
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError('');
    try {
      const activeGroup = group || (groupId ? await getLocationGroup(token, groupId) : null);
      const activeMember = activeGroup?.members.find((member) => member.user_id === user?.id);
      if (activeGroup && activeMember) {
        if (activeMember.sharing) await setLocationSharing(token, activeGroup.id, false);
        if (activeGroup.creator_id === user?.id) await endLocationGroup(token, activeGroup.id);
        else await leaveLocationGroup(token, activeGroup.id);
      }
      onStopLocationTracking();
      sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
      sessionStorage.removeItem(GROUP_KEY);
      setToken('');
      setGroupId('');
      setUser(null);
      onUserChange(null);
      acceptGroup(null);
      setNotice('Signed out; group access and sharing were stopped.');
    } catch (signOutError) {
      setError(`Could not safely sign out: ${signOutError.message}`);
    } finally {
      setBusy(false);
    }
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
            <p className="mt-1 text-xs text-slate-400">Server-authorized foreground sharing · up to {MAX_GROUP_MEMBERS} participants</p>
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
            Location sharing is off until you explicitly opt in
          </div>
          <p className="mt-1 text-amber-100/80">
            Share only with people you trust. This development service polls for updates every five seconds; use HTTPS before deployment.
          </p>
        </div>

        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">{notice}</p>}
        {externalNotice && <p role="status" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-100">{externalNotice}</p>}

        {authLoading ? (
          <p role="status" className="mt-4 text-sm text-slate-300">Checking your account…</p>
        ) : !user ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <form onSubmit={handleAuthenticate} className="rounded-xl border border-slate-700 bg-slate-950/50 p-4 sm:col-span-2">
              <h3 className="text-sm font-semibold text-white">{authMode === 'register' ? 'Create a sharing account' : 'Sign in to location sharing'}</h3>
              {authMode === 'register' && (
                <>
                  <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-display-name">Display name</label>
                  <input id="sharing-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={40} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                </>
              )}
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-email">Email</label>
              <input id="sharing-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={320} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-password">Password</label>
              <input id="sharing-password" type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={authMode === 'register' ? 10 : 1} maxLength={128} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              <button type="submit" disabled={busy} className="mt-4 w-full rounded-lg bg-cyan-600 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50">
                {busy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Sign in'}
              </button>
              <button type="button" onClick={() => setAuthMode((mode) => mode === 'login' ? 'register' : 'login')} className="mt-3 text-xs text-cyan-200 underline underline-offset-2">
                {authMode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account'}
              </button>
            </form>
          </div>
        ) : !group ? (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-slate-950/50 px-3 py-2 text-xs text-slate-300">
              <span>Signed in as <strong className="text-white">{user.display_name}</strong></span>
              <button type="button" disabled={busy} onClick={handleSignOut} className="inline-flex items-center gap-1 text-slate-400 hover:text-white">
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <form onSubmit={handleCreate} className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
                <h3 className="text-sm font-semibold text-white">Create a group</h3>
                <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-group-name">Group name</label>
                <input id="sharing-group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} required maxLength={48} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                <button type="submit" disabled={busy} className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                  Create temporary group
                </button>
                <p className="mt-2 text-[11px] text-slate-500">Group expires in 2 hours. Invitation expires in 30 minutes.</p>
              </form>
              <form onSubmit={handleJoin} className="rounded-xl border border-slate-700 bg-slate-950/50 p-4">
                <h3 className="text-sm font-semibold text-white">Join a group</h3>
                <label className="mt-3 block text-xs text-slate-300" htmlFor="sharing-invite-code">Invitation code or link code</label>
                <input id="sharing-invite-code" value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} required autoComplete="off" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-white" />
                <button type="submit" disabled={busy} className="mt-3 w-full rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50">
                  Join group
                </button>
                <p className="mt-2 text-[11px] text-slate-500">Joining never enables location sharing automatically.</p>
              </form>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950/50 p-4">
              <div>
                <p className="text-xs text-slate-400">Active group</p>
                <h3 className="mt-0.5 font-semibold text-white">{group.name}</h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  Ends {formatTime(group.expires_at)} · {participants.length}/{MAX_GROUP_MEMBERS} members
                </p>
              </div>
              {user.id === group.creator_id &&
                !group.invitation_revoked &&
                inviteCode &&
                new Date(group.invitation_expires_at).getTime() > Date.now() ? (
                <button type="button" onClick={handleCopyInvite} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700">
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy invite link'}
                </button>
              ) : user.id === group.creator_id ? (
                <button type="button" disabled={busy} onClick={handleInvitation} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100 disabled:opacity-50">
                  <Link2 className="h-3.5 w-3.5" /> Generate invitation
                </button>
              ) : null}
              {inviteCode && (
                <div className="w-full rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs text-cyan-200">
                  Invitation code: {inviteCode}
                </div>
              )}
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
                <button type="button" disabled={!isGeolocationSupported || busy} onClick={handleSharingToggle} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${participant?.sharing ? 'border border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20' : 'bg-cyan-600 text-white hover:bg-cyan-500'}`}>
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
                      <Radio className={`h-3 w-3 ${realtimeStatus === 'connected' ? 'text-emerald-400' : 'text-amber-300'}`} />
                      {realtimeStatus === 'connected' ? 'Live updates' :
                        realtimeStatus === 'connecting' ? 'Connecting · 30s reconcile' :
                          realtimeStatus === 'unavailable' ? 'Polling · 30s reconcile' :
                            realtimeStatus === 'unauthorized' ? 'Session expired' :
                              realtimeStatus === 'removed' ? 'Membership ended' :
                                'Reconnecting · 30s reconcile'}
                    </span>
              </div>
              <ul className="space-y-2">
                {participants.map((member) => {
                  const isSelf = member.user_id === user.id;
                  return (
                    <li key={member.user_id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-900 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${member.sharing ? 'bg-cyan-500/20 text-cyan-200' : 'bg-slate-700 text-slate-300'}`}>
                          {member.display_name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-100">{member.display_name}{isSelf ? ' (you)' : ''}</p>
                          <p className="text-[10px] text-slate-500">
                            {member.location_status === 'live' ? `Live · updated ${formatTime(member.location_updated_at)}` :
                              member.location_status === 'stale' ? 'Stale location' :
                                member.sharing ? 'Waiting for GPS fix' : 'Not sharing'}
                          </p>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] ${member.location_status === 'live' ? 'bg-emerald-500/15 text-emerald-300' : member.location_status === 'stale' ? 'bg-amber-500/15 text-amber-200' : 'bg-slate-800 text-slate-400'}`}>
                        {member.location_status === 'live' ? 'Live' : member.location_status === 'stale' ? 'Stale' : 'Waiting'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {user.id === group.creator_id && !group.invitation_revoked && (
                <button type="button" disabled={busy} onClick={() => runAction(
                  () => revokeLocationInvitation(token, group.id),
                  'Invitation revoked. Current members remain in the group.'
                )} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/10 disabled:opacity-50">
                  <Link2 className="h-3.5 w-3.5" /> Revoke invite
                </button>
              )}
              <button type="button" disabled={busy} onClick={handleLeave} className="rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50">
                {user.id === group.creator_id ? 'End group' : 'Leave group'}
              </button>
              <button type="button" disabled={busy} onClick={handleSignOut} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-400 hover:text-white disabled:opacity-50">
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>

            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              Browser GPS may stop when a device locks or suspends this page. Groups expire after 2 hours; locations are removed when sharing stops or the group ends.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
