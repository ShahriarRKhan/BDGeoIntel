import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, LoaderCircle, RefreshCcw, Save, ShieldCheck } from 'lucide-react';
import { assignAdminRoles, listAdminUsers } from '../lib/authAdminApi';

const ROLE_NAMES = ['Super Admin', 'Data Manager', 'Reviewer', 'Viewer'];

export default function AdminUserManagement({ accessToken, account }) {
  const [users, setUsers] = useState([]);
  const [draftRoles, setDraftRoles] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canManageUsers = useMemo(
    () => (account?.roles || []).includes('Super Admin'),
    [account]
  );

  const refresh = async () => {
    if (!accessToken) return;
    setBusy(true);
    setError('');
    try {
      const nextUsers = await listAdminUsers(accessToken);
      setUsers(nextUsers);
      setDraftRoles(Object.fromEntries(
        nextUsers.map((user) => [user.id, [...(user.roles || [])]])
      ));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (canManageUsers) refresh();
  }, [accessToken, canManageUsers]);

  const toggleRole = (userId, roleName) => {
    setDraftRoles((current) => {
      const existing = current[userId] || [];
      return {
        ...current,
        [userId]: existing.includes(roleName)
          ? existing.filter((role) => role !== roleName)
          : [...existing, roleName]
      };
    });
  };

  const saveRoles = async (user) => {
    const roles = draftRoles[user.id] || [];
    if (roles.length === 0) {
      setError('A user must keep at least one role.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await assignAdminRoles(accessToken, user.id, roles);
      setUsers((current) => current.map((candidate) =>
        candidate.id === updated.id ? updated : candidate
      ));
      setDraftRoles((current) => ({ ...current, [updated.id]: [...updated.roles] }));
      setNotice(`Updated roles for ${updated.display_name}.`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  };

  if (!canManageUsers) return null;

  return (
    <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            User and role management
          </h2>
          <p className="mt-1 text-xs text-slate-400">Role assignments are enforced by the backend.</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {notice}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {users.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-6 text-center text-xs text-slate-500">
            {busy ? 'Loading users…' : 'No users are available.'}
          </p>
        ) : users.map((user) => (
          <article key={user.id} className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3 md:grid-cols-[minmax(160px,0.7fr)_minmax(260px,1.3fr)_auto] md:items-center">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-200">{user.display_name}</p>
              <p className="mt-1 truncate text-[10px] text-slate-500">{user.email}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_NAMES.map((roleName) => {
                const checked = (draftRoles[user.id] || []).includes(roleName);
                return (
                  <label key={roleName} className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[10px] font-medium ${checked ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleRole(user.id, roleName)}
                    />
                    {roleName}
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => saveRoles(user)}
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
