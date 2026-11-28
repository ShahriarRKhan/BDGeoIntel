import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RefreshCcw } from 'lucide-react';
import {
  downloadDistrictWorkflowReport,
  getDistrictCoverageReport,
  getDistrictWorkflowReport,
  listIntelligenceDistricts
} from '../lib/intelligenceApi';

const EMPTY_WORKFLOW = {
  uploads_by_status: {},
  files_by_status: {},
  extraction_jobs_by_status: {},
  claims_by_status: {},
  district_content_by_status: {},
  sources_by_tier: {},
  events: []
};

function SummaryTable({ title, values }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <h3 className="text-xs font-semibold text-slate-200">{title}</h3>
      <dl className="mt-2 space-y-1">
        {Object.keys(values).length === 0 ? <p className="text-xs text-slate-500">No records.</p> :
          Object.entries(values).map(([label, count]) => (
            <div key={label} className="flex justify-between gap-3 text-xs">
              <dt className="text-slate-400">{label}</dt>
              <dd className="font-medium text-slate-200">{count}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

export default function AdminWorkflowReports({ accessToken, account }) {
  const [workflow, setWorkflow] = useState(EMPTY_WORKFLOW);
  const [coverage, setCoverage] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [districtCode, setDistrictCode] = useState('');
  const [submitterId, setSubmitterId] = useState('');
  const [fileType, setFileType] = useState('');
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  const roles = new Set(account?.roles || []);
  const canRead = roles.has('Super Admin') || roles.has('Reviewer');

  const refresh = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    setBusy(true);
    setError('');
    try {
      const [nextWorkflow, nextCoverage, nextDistricts] = await Promise.all([
        getDistrictWorkflowReport(accessToken, {
          since,
          until,
          district_code: districtCode,
          submitter_id: submitterId,
          file_type: fileType,
          state
        }),
        getDistrictCoverageReport(accessToken),
        listIntelligenceDistricts()
      ]);
      if (currentRequestId !== requestId.current) return;
      setWorkflow(nextWorkflow);
      setCoverage(nextCoverage);
      setDistricts(nextDistricts);
    } catch (loadError) {
      if (currentRequestId !== requestId.current) return;
      setError(loadError.message);
    } finally {
      if (currentRequestId === requestId.current) setBusy(false);
    }
  }, [accessToken, districtCode, fileType, since, state, submitterId, until]);

  useEffect(() => {
    if (accessToken && canRead) refresh();
  }, [accessToken, canRead, refresh]);

  if (!accessToken || !canRead) return null;

  const download = async () => {
    setError('');
    try {
      await downloadDistrictWorkflowReport(accessToken, {
        since,
        until,
        district_code: districtCode,
        submitter_id: submitterId,
        file_type: fileType,
        state
      });
    } catch (downloadError) {
      setError(downloadError.message);
    }
  };

  return (
    <section className="mt-6 space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Workflow and district coverage reports</h2>
          <p className="mt-1 text-xs text-slate-400">Review upload, extraction, submission, and publication status. Drafts remain private until approved.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] text-slate-400">Since
            <input type="date" value={since} onChange={(event) => setSince(event.target.value)} className="mt-1 block min-h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white" />
          </label>
          <label className="text-[11px] text-slate-400">Until
            <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} className="mt-1 block min-h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white" />
          </label>
          <label className="text-[11px] text-slate-400">District
            <select value={districtCode} onChange={(event) => setDistrictCode(event.target.value)} className="mt-1 block min-h-9 max-w-40 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white">
              <option value="">All districts</option>
              {districts.map((district) => <option key={district.code} value={district.code}>{district.name} · {district.code}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-slate-400">Submitter
            <select value={submitterId} onChange={(event) => setSubmitterId(event.target.value)} className="mt-1 block min-h-9 max-w-40 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white">
              <option value="">All submitters</option>
              {(workflow.available_submitters || []).map((submitter) => <option key={submitter.id} value={submitter.id}>{submitter.display_name}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-slate-400">File type
            <select value={fileType} onChange={(event) => setFileType(event.target.value)} className="mt-1 block min-h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white">
              <option value="">All types</option>
              <option value="application/pdf">PDF</option>
              <option value="application/vnd.openxmlformats-officedocument.wordprocessingml.document">DOCX</option>
              <option value="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">XLSX</option>
              <option value="text/csv">CSV</option>
            </select>
          </label>
          <label className="text-[11px] text-slate-400">State
            <select value={state} onChange={(event) => setState(event.target.value)} className="mt-1 block min-h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-white">
              <option value="">All states</option>
              {['uploaded', 'queued', 'processing', 'review', 'approved', 'pending', 'changes_requested', 'published', 'rejected', 'superseded', 'withdrawn', 'failed', 'completed', 'verified', 'unverified'].map((value) =>
                <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>
              )}
            </select>
          </label>
          <button type="button" onClick={refresh} disabled={busy} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50">
            <RefreshCcw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
          <button type="button" onClick={download} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
          </button>
        </div>
      </header>
      {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryTable title="Upload batches" values={workflow.uploads_by_status || {}} />
        <SummaryTable title="Uploaded files" values={workflow.files_by_status || {}} />
        <SummaryTable title="Extraction jobs" values={workflow.extraction_jobs_by_status || {}} />
        <SummaryTable title="Statistic claims" values={workflow.claims_by_status || {}} />
        <SummaryTable title="District content" values={workflow.district_content_by_status || {}} />
        <SummaryTable title="Source tiers" values={workflow.sources_by_tier || {}} />
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="min-w-full text-left text-xs">
          <caption className="p-3 text-left font-semibold text-slate-200">AI-assisted content and review provenance</caption>
          <thead className="bg-slate-950 text-slate-400">
            <tr>{['District', 'Type / language', 'Version', 'State', 'AI model', 'Citations', 'Review actions'].map((title) => <th key={title} className="whitespace-nowrap px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {(workflow.content_submissions || []).slice(0, 100).map((item) => (
              <tr key={item.id} className="border-t border-slate-800 align-top text-slate-300">
                <td className="whitespace-nowrap px-3 py-2">{item.district_code} · {item.title}</td>
                <td className="px-3 py-2">{item.content_type} / {item.language}</td>
                <td className="px-3 py-2">v{item.version}</td>
                <td className="px-3 py-2">{item.status}</td>
                <td className="px-3 py-2">{item.ai_model}</td>
                <td className="px-3 py-2">
                  {item.citations.map((citation) => (
                    <p key={citation.evidence_id} className="mb-1 max-w-xs">
                      {citation.source.title}: “{citation.quote}”
                      {citation.source.url && <> · <a href={citation.source.url} target="_blank" rel="noreferrer" className="text-sky-300 underline">source</a></>}
                    </p>
                  ))}
                </td>
                <td className="px-3 py-2">
                  {item.review_actions.map((action, index) => <p key={`${item.id}-${index}`}>{action.action}: {action.notes || '—'}</p>)}
                </td>
              </tr>
            ))}
            {workflow.content_submissions?.length === 0 && <tr><td className="px-3 py-3 text-slate-500" colSpan="7">No content submissions match these filters.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="min-w-full text-left text-xs">
          <caption className="p-3 text-left font-semibold text-slate-200">Numeric claims with source and evidence</caption>
          <thead className="bg-slate-950 text-slate-400">
            <tr>{['District', 'Statistic', 'Value / unit', 'Period', 'State', 'Source and evidence', 'Review actions'].map((title) => <th key={title} className="whitespace-nowrap px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {(workflow.numeric_claims || []).slice(0, 100).map((claim) => (
              <tr key={claim.id} className="border-t border-slate-800 align-top text-slate-300">
                <td className="whitespace-nowrap px-3 py-2">{claim.district_name || 'Unresolved'}</td>
                <td className="px-3 py-2">{claim.attribute_name || 'Unresolved'}</td>
                <td className="px-3 py-2">{String(claim.value)} {claim.unit_symbol || ''}</td>
                <td className="whitespace-nowrap px-3 py-2">{claim.period_start || '—'}</td>
                <td className="px-3 py-2">{claim.status}</td>
                <td className="px-3 py-2">
                  {claim.source_title || 'No source'}
                  {claim.source_url && <> · <a href={claim.source_url} target="_blank" rel="noreferrer" className="text-sky-300 underline">source</a></>}
                  {claim.evidence.map((evidence, index) => <p key={`${claim.id}-evidence-${index}`} className="mt-1 max-w-xs">“{evidence.quotation}”</p>)}
                </td>
                <td className="px-3 py-2">
                  {claim.review_actions.map((action, index) => <p key={`${claim.id}-action-${index}`}>{action.action}: {action.notes || '—'}</p>)}
                </td>
              </tr>
            ))}
            {workflow.numeric_claims?.length === 0 && <tr><td className="px-3 py-3 text-slate-500" colSpan="7">No numeric claims match these filters.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="min-w-full text-left text-xs">
          <caption className="p-3 text-left font-semibold text-slate-200">Published district coverage</caption>
          <thead className="bg-slate-950 text-slate-400">
            <tr>{['BBS code', 'District', 'Overview', 'Statistics', 'Events', 'Numeric observations', 'Languages'].map((title) => <th key={title} className="whitespace-nowrap px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {coverage.map((row) => (
              <tr key={row.district_code} className="border-t border-slate-800 text-slate-300">
                <td className="px-3 py-2">{row.district_code}</td>
                <td className="px-3 py-2">{row.district_name}</td>
                <td className="px-3 py-2">{row.published_overviews}</td>
                <td className="px-3 py-2">{row.published_statistics_narratives}</td>
                <td className="px-3 py-2">{row.published_events}</td>
                <td className="px-3 py-2">{row.published_numeric_observations}</td>
                <td className="px-3 py-2">{row.languages.join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="min-w-full text-left text-xs">
          <caption className="p-3 text-left font-semibold text-slate-200">Recent audited workflow actions (up to 100 shown; CSV includes up to 5,000)</caption>
          <thead className="bg-slate-950 text-slate-400">
            <tr>{['Date', 'Action', 'Target', 'Actor', 'Review note'].map((title) => <th key={title} className="whitespace-nowrap px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {(workflow.events || []).slice(0, 100).map((event, index) => (
              <tr key={`${event.target_id}-${event.action}-${index}`} className="border-t border-slate-800 text-slate-300">
                <td className="whitespace-nowrap px-3 py-2">{new Date(event.created_at).toLocaleString()}</td>
                <td className="px-3 py-2">{event.action}</td>
                <td className="px-3 py-2">{event.target_type}</td>
                <td className="px-3 py-2">{event.actor_id || 'System'}</td>
                <td className="max-w-sm px-3 py-2">{event.details?.notes || event.details?.reason || '—'}</td>
              </tr>
            ))}
            {workflow.events?.length === 0 && <tr><td className="px-3 py-3 text-slate-500" colSpan="5">No audited actions in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
