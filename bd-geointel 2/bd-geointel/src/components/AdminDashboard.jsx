import { ArrowLeft, Database, FileText, Shield, Users } from 'lucide-react';
import { LocateFixed } from 'lucide-react';
import AdminModal from './AdminModal';
import AdminDocumentWorkspace from './AdminDocumentWorkspace';
import AdminUserManagement from './AdminUserManagement';
import DistrictContentWorkspace from './DistrictContentWorkspace';
import AdminWorkflowReports from './AdminWorkflowReports';

export default function AdminDashboard({
  districts,
  onOpenEditor,
  onCloseEditor,
  isEditorOpen,
  onBack,
  onOpenLocation,
  accessToken,
  account,
  isTestMode = false,
  onTokenChange,
  onAccountChange
}) {
  return (
    <main className="min-h-dvh bg-slate-950 px-4 py-6 text-slate-100 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-400">Admin workspace</p>
              <h1 className="mt-1 text-2xl font-semibold">Data management</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to explorer
          </button>
          {onOpenLocation && (
            <button
              type="button"
              onClick={onOpenLocation}
              aria-label="Open live location sharing"
              title="Live location sharing"
              className="grid h-11 w-11 place-items-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 transition hover:bg-cyan-500/20"
            >
              <LocateFixed className="h-5 w-5" />
            </button>
          )}
        </header>

        <div role={isTestMode ? 'alert' : undefined} className="mt-6 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm leading-6 text-amber-100">
          {isTestMode
            ? 'Local admin test mode is active. This development-only session bypasses credential sign-in and has Super Admin permissions. Keep the API bound to localhost; never enable this mode in production.'
            : 'Admin navigation is selected from backend-issued role assignments. FastAPI enforces document permissions; the frontend only presents controls available to the signed-in role.'}
        </div>

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { label: 'District records', value: districts.length, icon: Database },
            { label: 'Knowledge documents', value: 'Upload → review → publish', icon: FileText },
            { label: 'User management', value: 'Super Admin access', icon: Users }
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <Icon className="h-5 w-5 text-emerald-400" />
              <p className="mt-4 text-xs text-slate-400">{label}</p>
              <p className="mt-1 text-lg font-semibold text-white">{value}</p>
            </div>
          ))}
        </section>

        <div className="mt-6">
          <AdminDocumentWorkspace
            accessToken={accessToken}
            account={account}
            onTokenChange={onTokenChange}
            onAccountChange={onAccountChange}
          />
        </div>

        <div className="mt-6">
          <DistrictContentWorkspace accessToken={accessToken} account={account} />
        </div>

        <AdminWorkflowReports accessToken={accessToken} account={account} />

        <AdminUserManagement accessToken={accessToken} account={account} />

        <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Numeric observations</h2>
              <p className="mt-1 text-xs text-slate-400">Submit source-backed district statistics for review, then publish approved observations to the map and Copilot.</p>
            </div>
            <button
              type="button"
              onClick={onOpenEditor}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              Manage observations
            </button>
          </div>
        </section>
      </div>

      <AdminModal
        isOpen={isEditorOpen}
        onClose={onCloseEditor}
        accessToken={accessToken}
        account={account}
      />
    </main>
  );
}
