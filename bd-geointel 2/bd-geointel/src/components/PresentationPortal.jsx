import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  Compass,
  Database,
  Globe2,
  LocateFixed,
  Layers3,
  LockKeyhole,
  LogOut,
  Map,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  getLocationUser,
  createLocalAdminTestSession,
  loginLocalAdmin,
  LOCAL_ADMIN_EMAIL,
  LOCAL_ADMIN_TEST_EMAIL,
  loginLocationUser,
  registerLocationUser,
  requestLocationPasswordReset,
  updateLocationPassword,
  logoutLocationUser,
  LOCATION_ACCESS_TOKEN_KEY
} from '../lib/locationGroupsApi';
import { isSupabaseConfigured } from '../lib/supabaseClient';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: BarChart3, group: 'Workspace' },
  { id: 'explorer', label: 'District explorer', icon: Compass, group: 'Workspace' },
  { id: 'boundaries', label: 'Boundary map', icon: Layers3, group: 'Workspace' },
  { id: 'zilla', label: 'Zilla intelligence', icon: Activity, group: 'Workspace' },
  { id: 'google', label: 'Google Maps preview', icon: Globe2, group: 'Workspace' }
];

const PAGE_TITLES = {
  overview: 'Overview',
  explorer: 'District explorer',
  boundaries: 'Boundary map',
  zilla: 'Zilla intelligence',
  google: 'Google Maps preview'
};

const CHART_COLORS = ['#33c3a2', '#6d9df7', '#e8b85e', '#a78bfa', '#ed8b72', '#58b7cc'];

function formatPopulation(value) {
  return `${(value / 1_000_000).toFixed(1)}M`;
}

function PrototypeLogin({ onLogin, recoverySessionActive = false, onRecoveryComplete }) {
  const [authMode, setAuthMode] = useState(recoverySessionActive ? 'recovery' : 'login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const supabaseEnabled = isSupabaseConfigured();

  useEffect(() => {
    if (recoverySessionActive) {
      setAuthMode('recovery');
      setAuthError('');
      setAuthNotice('');
    }
  }, [recoverySessionActive]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      if (authMode === 'forgot') {
        await requestLocationPasswordReset(email);
        setAuthNotice(
          'If an account exists for this email, a password reset link will be sent.'
        );
        return;
      }

      if (authMode === 'recovery') {
        if (password !== confirmPassword) {
          throw new Error('The passwords do not match.');
        }
        await updateLocationPassword(password);
        await logoutLocationUser();
        setPassword('');
        setConfirmPassword('');
        setAuthMode('login');
        setAuthNotice('Password updated. Sign in with your new password.');
        onRecoveryComplete?.();
        return;
      }

      let authToken = '';
      if (authMode === 'register') {
        const registered = await registerLocationUser({
          email: email.trim(),
          displayName: displayName.trim(),
          password
        });
        if (registered?.requiresEmailConfirmation) {
          setAuthMode('login');
          setPassword('');
          setAuthNotice('Account created. Check your email to confirm your address, then sign in.');
          return;
        }
        authToken = registered?.access_token || '';
      }
      if (!authToken) {
        const isLocalAdmin = import.meta.env.DEV &&
          email.trim().toLowerCase() === LOCAL_ADMIN_EMAIL;
        const auth = isLocalAdmin
          ? await loginLocalAdmin({ email: email.trim(), password })
          : await loginLocationUser({ email: email.trim(), password });
        authToken = auth.access_token;
      }
      const account = await getLocationUser(authToken);
      sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, authToken);
      onLogin({
        id: account.id,
        email: account.email,
        name: account.display_name,
        roles: account.roles || [],
        role: (account.roles || []).some((role) =>
          ['Super Admin', 'Data Manager', 'Reviewer'].includes(role)
        ) ? 'admin' : 'viewer'
      });
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const isRecovery = authMode === 'recovery';
  const isForgotPassword = authMode === 'forgot';
  const isRegister = authMode === 'register';

  const handleAdminTestLogin = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      const auth = await createLocalAdminTestSession();
      const account = await getLocationUser(auth.access_token);
      sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, auth.access_token);
      onLogin({
        id: account.id,
        email: account.email,
        name: account.display_name,
        roles: account.roles || [],
        role: 'admin',
        isTestAccount: account.email === LOCAL_ADMIN_TEST_EMAIL
      });
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <main className="min-h-dvh bg-[#f5f7f6] text-slate-900">
      <div className="grid min-h-dvh lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative flex min-h-[420px] flex-col justify-between overflow-hidden bg-[#102a2a] p-7 text-white sm:p-10 lg:min-h-dvh lg:p-14">
          <div className="absolute -right-28 top-16 h-80 w-80 rounded-full border border-white/10" />
          <div className="absolute -right-12 top-32 h-64 w-64 rounded-full border border-white/10" />
          <div className="absolute bottom-16 right-10 h-48 w-48 rounded-full bg-teal-300/10 blur-3xl" />

          <a href="#login" className="relative z-10 flex w-fit items-center gap-3" aria-label="BD GeoIntel home">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-300 text-[#102a2a] shadow-lg shadow-teal-950/25">
              <MapPin size={23} strokeWidth={2.4} />
            </span>
            <span>
              <span className="block text-lg font-bold tracking-tight">BD GeoIntel</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-teal-100/65">
                District intelligence
              </span>
            </span>
          </a>

          <div className="relative z-10 max-w-xl py-12 lg:py-0">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal-200/20 bg-white/5 px-3 py-1.5 text-xs text-teal-100">
              <span className="h-2 w-2 rounded-full bg-teal-300" />
              Bangladesh · interactive geospatial demo
            </span>
            <h1 className="max-w-xl text-4xl font-semibold leading-[1.12] tracking-tight sm:text-5xl lg:text-[3.65rem]">
              See the bigger picture, district by district.
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-7 text-slate-300 sm:text-base">
              Explore a connected view of Bangladesh through interactive maps, district indicators and local data tools.
            </p>

            <div className="mt-9 grid max-w-lg grid-cols-3 gap-3">
              {[
                ['64', 'district boundaries'],
                ['8', 'divisions'],
                ['Live', 'map exploration']
              ].map(([value, label]) => (
                <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur-sm">
                  <span className="block text-xl font-semibold text-white">{value}</span>
                  <span className="mt-1 block text-[10px] leading-4 text-slate-300">{label}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="relative z-10 text-xs text-slate-400">
            SE-331 Capstone <span className="mx-2 text-slate-600">/</span> Presentation prototype
          </p>
        </section>

        <section id="login" className="flex items-center justify-center px-6 py-12 sm:px-10 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-9 lg:hidden">
              <div className="flex items-center gap-2 text-base font-bold">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#dff5ed] text-[#14745c]">
                  <MapPin size={19} />
                </span>
                BD GeoIntel
              </div>
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#16866d]">
              {isRecovery ? 'Account recovery' : isForgotPassword ? 'Password recovery' : isRegister ? 'New account' : 'Welcome back'}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              {isRecovery
                ? 'Choose a new password'
                : isForgotPassword
                  ? 'Reset your password'
                  : isRegister
                    ? 'Create your account'
                    : 'Sign in to explore'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {isRecovery
                ? 'Set a new password for your account.'
                : isForgotPassword
                  ? 'Enter your account email and we will send a secure reset link if it is registered.'
                  : 'Enter the demo workspace to browse district intelligence and map views.'}
            </p>

            {!isRecovery && !isForgotPassword && (
              <div className="mt-6 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`rounded-lg py-2 transition ${
                  authMode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`rounded-lg py-2 transition ${
                  isRegister ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Create account
              </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              {isRegister && (
                <label className="block text-sm font-medium text-slate-700">
                  Display name
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={40}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Your name"
                    className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                  />
                </label>
              )}

              <label className="block text-sm font-medium text-slate-700">
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                />
              </label>

              {!isForgotPassword && (
                <>
                  <label className="block text-sm font-medium text-slate-700">
                    {isRecovery ? 'New password' : 'Password'}
                    <span className="relative mt-2 block">
                      <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        autoComplete={isRecovery ? 'new-password' : 'current-password'}
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={isRecovery ? 'Enter a new password' : 'Enter your account password'}
                        className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                      />
                    </span>
                  </label>
                  {isRecovery && (
                    <label className="block text-sm font-medium text-slate-700">
                      Confirm new password
                      <span className="relative mt-2 block">
                        <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="password"
                          autoComplete="new-password"
                          required
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          placeholder="Re-enter your new password"
                          className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                        />
                      </span>
                    </label>
                  )}
                  {!isRecovery && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        {supabaseEnabled
                          ? 'Supabase Auth sign-in (local admin uses backend auth)'
                          : 'Backend account sign-in'}
                      </span>
                      <span className="font-medium text-slate-400">Server-issued roles</span>
                    </div>
                  )}
                </>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16775f] text-sm font-semibold text-white shadow-lg shadow-teal-900/15 transition hover:bg-[#11644f] focus:outline-none focus:ring-4 focus:ring-teal-700/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authBusy
                  ? (isForgotPassword ? 'Sending reset link…' : isRecovery ? 'Updating password…' : isRegister ? 'Creating account…' : 'Signing in…')
                  : (isForgotPassword ? 'Send reset link' : isRecovery ? 'Update password' : isRegister ? 'Create account' : 'Sign in')}
                <ArrowRight size={16} />
              </button>
            </form>

            {authMode === 'login' && supabaseEnabled && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('forgot');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className="mt-4 text-sm font-medium text-[#16775f] hover:text-[#11644f]"
              >
                Forgot password?
              </button>
            )}
            {(isForgotPassword || isRegister) && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className="mt-4 block text-sm font-medium text-[#16775f] hover:text-[#11644f]"
              >
                Back to sign in
              </button>
            )}

            {authNotice && (
              <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-5 text-emerald-800">
                {authNotice}
              </p>
            )}

            {import.meta.env.DEV && !isRecovery && !isForgotPassword && (
              <button
                type="button"
                onClick={handleAdminTestLogin}
                disabled={authBusy}
                className="mt-3 flex h-12 w-full items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-950 transition hover:bg-amber-100 focus:outline-none focus:ring-4 focus:ring-amber-700/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authBusy ? 'Opening test workspace…' : 'Open admin workspace (local test only)'}
              </button>
            )}

            {authError && (
              <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700">
                {authError}
              </p>
            )}

            {!isRecovery && !isForgotPassword && (
              <>
                <div className="my-6 flex items-center gap-3 text-[10px] uppercase tracking-widest text-slate-400">
                  <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={() => onLogin({ name: 'Demo viewer', role: 'viewer', roles: ['Viewer'] })}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:border-teal-700/40 hover:bg-teal-50/50"
                >
                  Continue as a guest
                </button>
              </>
            )}

            {!isRecovery && !isForgotPassword && (
              <div className="mt-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-5 text-amber-900">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-amber-700" />
                <p>
                  <strong>Connected account sign-in.</strong>{' '}
                  {supabaseEnabled
                    ? 'Supabase Auth handles your credentials; BD GeoIntel receives only your access token for role authorization. The local development admin account uses backend authentication.'
                    : 'Your email and password are sent to the configured BD GeoIntel API.'}{' '}
                  Guest/demo access does not require an account. The separate admin test access is development-only and requires the backend test flag.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function StatCard({ icon: Icon, label, value, caption, trend, tone = 'teal' }) {
  const tones = {
    teal: 'bg-teal-50 text-teal-700',
    blue: 'bg-blue-50 text-blue-700',
    amber: 'bg-amber-50 text-amber-700',
    violet: 'bg-violet-50 text-violet-700'
  };

  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <span className={`grid h-10 w-10 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon size={19} />
        </span>
        {trend && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">
            <ArrowUpRight size={12} /> {trend}
          </span>
        )}
      </div>
      <p className="mt-4 text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-[11px] text-slate-400">{caption}</p>
    </article>
  );
}

function OverviewPage({ districts, onOpenPage, onSelectDistrict }) {
  const [query, setQuery] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('All divisions');
  const divisions = useMemo(() => [...new Set(districts.map(({ division }) => division))].sort(), [districts]);
  const filtered = useMemo(() => districts.filter((district) => {
    const matchesDivision = selectedDivision === 'All divisions' || district.division === selectedDivision;
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const matchesQuery = !normalizedQuery ||
      `${district.name} ${district.bnName} ${district.division}`.toLocaleLowerCase().includes(normalizedQuery);
    return matchesDivision && matchesQuery;
  }), [districts, query, selectedDivision]);

  const averageLiteracy = districts.length
    ? districts.reduce((total, district) => total + district.literacyRate, 0) / districts.length
    : 0;
  const mostDense = [...districts].sort((first, second) => second.densityKm2 - first.densityKm2)[0];
  const totalPopulation = districts.reduce((total, district) => total + district.population, 0);
  const chartData = [...districts]
    .sort((first, second) => second.population - first.population)
    .slice(0, 6)
    .map((district) => ({
      name: district.name,
      population: Number((district.population / 1_000_000).toFixed(1)),
      literacy: district.literacyRate
    }));

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 xl:p-8">
      <section className="relative overflow-hidden rounded-[26px] bg-[#123a36] px-5 py-7 text-white sm:px-8 sm:py-9">
        <div className="absolute -right-12 -top-28 h-72 w-72 rounded-full border border-white/10" />
        <div className="absolute -right-1 top-0 h-52 w-52 rounded-full border border-white/10" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-100/20 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-teal-100">
              <Sparkles size={13} /> Bangladesh district intelligence
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">A clearer view of every district.</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-teal-50/75">
              Explore local sample indicators, open detailed map views, and compare district profiles in one workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenPage('explorer')}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#d7f2e7] px-4 text-sm font-semibold text-[#155342] transition hover:bg-white"
          >
            Open district explorer <ArrowRight size={16} />
          </button>
        </div>
        <div className="relative mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-[11px] text-teal-50/70">
          <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-teal-300" /> Interactive maps</span>
          <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-teal-300" /> District comparison</span>
          <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-teal-300" /> Local sample data</span>
          <span className="ml-auto rounded-md bg-white/10 px-2 py-1 font-medium text-teal-100">DEMO WORKSPACE</span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard icon={Map} label="District records" value={districts.length} caption="Local dashboard sample" tone="teal" />
        <StatCard icon={Users} label="Sample population" value={formatPopulation(totalPopulation)} caption="Sum of bundled district records" tone="blue" />
        <StatCard icon={BarChart3} label="Average literacy" value={`${averageLiteracy.toFixed(1)}%`} caption="Average across the sample" tone="violet" />
        <StatCard icon={Activity} label="Highest density" value={`${mostDense?.densityKm2.toLocaleString() ?? '—'}`} caption={`${mostDense?.name ?? 'No data'} · people/km²`} tone="amber" />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.4fr_0.9fr]">
        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-700">District snapshot</p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Population across the sample</h2>
              <p className="mt-1 text-xs text-slate-500">Six largest bundled district records · population in millions</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPage('explorer')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-600"
            >
              Explore map <ArrowRight size={14} />
            </button>
          </div>
          <div className="mt-5 h-[245px] w-full" role="img" aria-label="Bar chart comparing population in six bundled district records">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef2f1" strokeDasharray="3 4" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: '#738078', fontSize: 10 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: '#738078', fontSize: 10 }} />
                <Tooltip
                  cursor={{ fill: '#f3f7f5' }}
                  contentStyle={{ border: '1px solid #e2e8e5', borderRadius: 12, fontSize: 12 }}
                  formatter={(value) => [`${value}M`, 'Population']}
                />
                <Bar dataKey="population" radius={[6, 6, 0, 0]} maxBarSize={38}>
                  {chartData.map((district, index) => <Cell key={district.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center gap-2 border-t border-slate-100 pt-3 text-[10px] text-slate-400">
            <Database size={13} /> Values come from the bundled sample and are not independently verified.
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-700">Workspace shortcuts</p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Explore project views</h2>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-50 text-teal-700"><Compass size={18} /></span>
          </div>
          <div className="mt-4 space-y-2">
            {[
              { id: 'explorer', icon: MapPin, title: 'District explorer', detail: 'Search, inspect and compare records', tint: 'text-teal-700 bg-teal-50' },
              { id: 'boundaries', icon: Layers3, title: 'Boundary map', detail: 'District and upazila geometries', tint: 'text-blue-700 bg-blue-50' },
              { id: 'zilla', icon: Activity, title: 'Zilla intelligence', detail: 'Verified-status indicator view', tint: 'text-violet-700 bg-violet-50' },
              { id: 'google', icon: Globe2, title: 'Google Maps preview', detail: 'Provider map demo (configuration required)', tint: 'text-amber-700 bg-amber-50' }
            ].map(({ id, icon: Icon, title, detail, tint }) => (
              <button
                key={id}
                type="button"
                onClick={() => onOpenPage(id)}
                className="group flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:border-teal-200 hover:bg-teal-50/40"
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tint}`}><Icon size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-800">{title}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-500">{detail}</span>
                </span>
                <ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-700" />
              </button>
            ))}
          </div>
        </article>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-700">District directory</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Browse the local sample</h2>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search sample districts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search a district..."
                className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-xs outline-none focus:border-teal-600 sm:w-48"
              />
            </label>
            <label className="relative">
              <select
                aria-label="Filter sample by division"
                value={selectedDivision}
                onChange={(event) => setSelectedDivision(event.target.value)}
                className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-xs text-slate-700 outline-none focus:border-teal-600 sm:w-44"
              >
                <option>All divisions</option>
                {divisions.map((division) => <option key={division}>{division}</option>)}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left">
            <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold sm:px-6">District</th>
                <th className="px-4 py-3 font-semibold">Division</th>
                <th className="px-4 py-3 text-right font-semibold">Population</th>
                <th className="px-4 py-3 text-right font-semibold">Density</th>
                <th className="px-4 py-3 text-right font-semibold">Literacy</th>
                <th className="w-10 px-4 py-3" aria-label="Open district" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 6).map((district, index) => (
                <tr key={district.id} className="group transition hover:bg-teal-50/30">
                  <td className="px-5 py-3 sm:px-6">
                    <button type="button" onClick={() => onSelectDistrict(district)} className="flex items-center gap-3 text-left">
                      <span className="grid h-8 w-8 place-items-center rounded-lg text-[10px] font-bold text-white" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}>
                        {district.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span>
                        <span className="block text-xs font-semibold text-slate-800">{district.name}</span>
                        <span className="block text-[10px] text-slate-400">{district.bnName}</span>
                      </span>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{district.division}</td>
                  <td className="px-4 py-3 text-right text-xs font-medium text-slate-700">{district.population.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-xs text-slate-600">{district.densityKm2.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-xs font-semibold text-teal-800">{district.literacyRate}%</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => onSelectDistrict(district)} aria-label={`Explore ${district.name}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 transition hover:bg-teal-100 hover:text-teal-800">
                      <ArrowUpRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan="6" className="px-5 py-10 text-center text-xs text-slate-500">No matching districts in this sample.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[10px] text-slate-400 sm:px-6">
          <span>Showing {Math.min(filtered.length, 6)} of {filtered.length} matching sample records</span>
          <button type="button" onClick={() => onOpenPage('explorer')} className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:text-teal-600">
            Open full explorer <ArrowRight size={13} />
          </button>
        </div>
      </section>
    </div>
  );
}

function ProjectPage({ onOpenPage }) {
  return (
    <div className="mx-auto max-w-[1100px] space-y-6 p-4 sm:p-6 xl:p-8">
      <section className="rounded-[26px] bg-[#123a36] p-6 text-white sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">Project at a glance</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">A presentation-ready workspace for BD GeoIntel.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-teal-50/75">
          Navigate from a concise overview to the existing district map, administrative boundaries, and zilla intelligence views.
        </p>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        {NAV_ITEMS.filter(({ id }) => id !== 'overview').map(({ id, label, icon: Icon }, index) => (
          <button key={id} type="button" onClick={() => onOpenPage(id)} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-800"><Icon size={21} /></span>
            <span className="flex-1">
              <span className="block text-sm font-semibold text-slate-900">{label}</span>
              <span className="mt-1 block text-xs text-slate-500">
                {index === 0 ? 'District records, profiles, chat prototype and live-location controls.' :
                  index === 1 ? 'Explore the 64-district and upazila boundary layers.' :
                    index === 2 ? 'Inspect district metrics with verified-status data filtering.' :
                      'Optional provider map integration; external configuration is required.'}
              </span>
            </span>
            <ArrowRight size={17} className="text-slate-400" />
          </button>
        ))}
      </section>
      <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        This presentation view combines bundled district samples with connected account, location-sharing, and document-ingestion APIs. Bundled sample indicators are not independently verified and remain separate from authoritative published observations.
      </aside>
    </div>
  );
}

export default function PresentationPortal({
  districts,
  presenterName,
  userRole,
  onOpenPage,
  onOpenAdmin,
  onOpenLocation,
  onSelectDistrict,
  onSignOut
}) {
  const [activePage, setActivePage] = useState('overview');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const displayName = presenterName.includes('@') ? presenterName.split('@')[0] : presenterName;
  const initials = displayName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

  const navigate = (page) => {
    if (page === 'project') {
      setActivePage('project');
    } else {
      onOpenPage(page);
    }
    setIsMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-dvh bg-[#f5f7f6] text-slate-900">
      {isMobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/35 lg:hidden"
        />
      )}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[258px] flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-[76px] items-center justify-between border-b border-slate-100 px-5">
          <a href="#overview" onClick={(event) => { event.preventDefault(); setActivePage('overview'); }} className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#dff5ed] text-[#16775f]"><MapPin size={21} /></span>
            <span>
              <span className="block text-sm font-bold tracking-tight text-slate-900">BD GeoIntel</span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.17em] text-slate-400">Spatial workspace</span>
            </span>
          </a>
          <button type="button" onClick={() => setIsMobileMenuOpen(false)} aria-label="Close menu" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"><X size={17} /></button>
        </div>

        <div className="px-4 pt-6">
          <p className="px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspace</p>
          <nav aria-label="Main navigation" className="mt-2 space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                aria-current={activePage === id ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${activePage === id ? 'bg-[#e8f5ef] text-[#146b53]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}
              >
                <Icon size={17} strokeWidth={activePage === id ? 2.3 : 1.8} />
                <span className="flex-1">{label}</span>
                {activePage === id && <span className="h-1.5 w-1.5 rounded-full bg-teal-700" />}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-7 px-4">
          <p className="px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">About</p>
          <button type="button" onClick={() => navigate('project')} aria-current={activePage === 'project' ? 'page' : undefined} className={`mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${activePage === 'project' ? 'bg-[#e8f5ef] text-[#146b53]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}>
            <Compass size={17} /> Project overview
          </button>
          {userRole === 'admin' && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="mt-2 flex w-full items-center gap-3 rounded-xl border border-teal-100 px-3 py-2.5 text-left text-xs font-semibold text-teal-800 transition hover:bg-teal-50"
            >
              <ShieldCheck size={17} /> Admin workspace
            </button>
          )}
          {onOpenLocation && (
            <button
              type="button"
              onClick={onOpenLocation}
              aria-label="Open live location sharing"
              title="Live location sharing"
              className="mt-2 flex w-full items-center gap-3 rounded-xl border border-cyan-100 px-3 py-2.5 text-left text-xs font-semibold text-cyan-800 transition hover:bg-cyan-50"
            >
              <LocateFixed size={17} /> Live location
            </button>
          )}
        </div>

        <div className="mt-auto p-4">
          <div className="rounded-2xl border border-teal-100 bg-[#f0f8f4] p-3.5">
            <div className="flex items-center gap-2 text-[10px] font-semibold text-teal-900"><Sparkles size={14} /> Presentation mode</div>
            <p className="mt-1.5 text-[10px] leading-4 text-slate-500">Connected account · backed district data · bundled sample indicators</p>
          </div>
          <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-4">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#d8eee5] text-xs font-bold text-[#176d56]">{initials || 'DP'}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-slate-800">{displayName}</span>
              <span className="block text-[10px] text-slate-400">{userRole === 'admin' ? 'Admin prototype session' : 'Viewer session'}</span>
            </span>
            <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-800">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur sm:px-6 xl:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setIsMobileMenuOpen(true)} aria-label="Open navigation menu" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 lg:hidden"><Menu size={17} /></button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                <span>Workspace</span><span>/</span><span className="truncate font-medium text-slate-600">{PAGE_TITLES[activePage] || 'Project overview'}</span>
              </div>
              <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">{PAGE_TITLES[activePage] || 'Project overview'}</p>
            </div>
          </div>
          <div className="ml-3 flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-800 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Demo environment
            </span>
            <div className="relative">
              <button type="button" onClick={() => setIsNotificationsOpen((open) => !open)} aria-label="Show prototype notice" aria-expanded={isNotificationsOpen} className="relative grid h-9 w-9 place-items-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50">
                <Bell size={16} /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-amber-400" />
              </button>
              {isNotificationsOpen && (
                <div role="status" className="absolute right-0 top-11 z-30 w-64 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-600 shadow-xl">
                  Presentation prototype is using bundled sample data. External maps may need provider configuration.
                </div>
              )}
            </div>
            <button type="button" onClick={onSignOut} className="hidden h-9 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 sm:flex">
              Sign out <LogOut size={14} />
            </button>
          </div>
        </header>

        {activePage === 'overview'
          ? <OverviewPage districts={districts} onOpenPage={navigate} onSelectDistrict={onSelectDistrict} />
          : <ProjectPage onOpenPage={navigate} />}

        <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5 pb-5 text-[10px] text-slate-400 sm:px-8">
          <span>BD GeoIntel · SE-331 Capstone presentation prototype</span>
          <span>Source labels and sample indicators are not independently verified.</span>
        </footer>
      </main>
    </div>
  );
}

export { PrototypeLogin };
