import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, LoaderCircle, RefreshCcw, Sparkles } from 'lucide-react';
import { listUploadBatches } from '../lib/uploadApi';
import {
  createDistrictContentDraft,
  createUploadedFileSource,
  createUrlSource,
  listDistrictContentDrafts,
  listIntelligenceDistricts,
  listIntelligenceSources,
  reviseDistrictContentDraft,
  reviewDistrictContentDraft,
  verifyIntelligenceSource,
  withdrawDistrictContentDraft
} from '../lib/intelligenceApi';

const CONTENT_TYPES = [
  { value: 'overview', label: 'District overview' },
  { value: 'statistics', label: 'Statistics narrative' },
  { value: 'event', label: 'Dated history or event' }
];

export default function DistrictContentWorkspace({ accessToken, account }) {
  const [districts, setDistricts] = useState([]);
  const [sources, setSources] = useState([]);
  const [batches, setBatches] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [reviewNotes, setReviewNotes] = useState({});
  const [revisionValues, setRevisionValues] = useState({});
  const [districtCode, setDistrictCode] = useState('');
  const [contentType, setContentType] = useState('overview');
  const [language, setLanguage] = useState('en');
  const [selectedSourceIds, setSelectedSourceIds] = useState([]);
  const [fileId, setFileId] = useState('');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [sourceTier, setSourceTier] = useState('unspecified');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const roles = useMemo(() => new Set(account?.roles || []), [account?.roles]);
  const canSubmit = roles.has('Super Admin') || roles.has('Data Manager');
  const canReview = roles.has('Super Admin') || roles.has('Reviewer');
  const canVerifySources = canReview;
  const extractedFiles = useMemo(() => batches.flatMap((batch) =>
    batch.files
      .filter((file) => file.jobs.some((job) => job.status === 'completed'))
      .map((file) => ({ ...file, batch_created_at: batch.created_at }))
  ), [batches]);

  const refresh = async () => {
    const [nextDistricts, nextSources, nextDrafts, nextBatches] = await Promise.all([
      listIntelligenceDistricts(),
      listIntelligenceSources(accessToken),
      listDistrictContentDrafts(accessToken, statusFilter),
      listUploadBatches(accessToken)
    ]);
    setDistricts(nextDistricts);
    setSources(nextSources);
    setDrafts(nextDrafts);
    setBatches(nextBatches);
    setDistrictCode((current) => current || nextDistricts[0]?.code || '');
    setFileId((current) => current || nextBatches.flatMap((batch) => batch.files)
      .find((file) => file.jobs.some((job) => job.status === 'completed'))?.id || '');
  };

  useEffect(() => {
    if (!accessToken) return undefined;
    let active = true;
    Promise.all([
      listIntelligenceDistricts(),
      listIntelligenceSources(accessToken),
      listDistrictContentDrafts(accessToken, statusFilter),
      listUploadBatches(accessToken)
    ]).then(([nextDistricts, nextSources, nextDrafts, nextBatches]) => {
      if (!active) return;
      setDistricts(nextDistricts);
      setSources(nextSources);
      setDrafts(nextDrafts);
      setBatches(nextBatches);
      setDistrictCode(nextDistricts[0]?.code || '');
      setFileId(nextBatches.flatMap((batch) => batch.files)
        .find((file) => file.jobs.some((job) => job.status === 'completed'))?.id || '');
    }).catch((loadError) => {
      if (active) setError(loadError.message);
    });
    return () => { active = false; };
  }, [accessToken, statusFilter]);

  const handleUrlIngest = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const source = await createUrlSource(accessToken, {
        url,
        title: title || null,
        organization: organization || null,
        source_tier: sourceTier
      });
      setSources((current) => [source, ...current.filter((item) => item.id !== source.id)]);
      setSelectedSourceIds((current) => [...new Set([...current, source.id])]);
      setUrl('');
      setTitle('');
      setNotice(`Source indexed with extracted evidence: ${source.title}`);
    } catch (ingestError) {
      setError(ingestError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleFileSource = async () => {
    if (!fileId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const file = extractedFiles.find((item) => item.id === fileId);
      const source = await createUploadedFileSource(accessToken, fileId, {
        title: title || file?.original_name || null,
        organization: organization || null,
        source_tier: sourceTier
      });
      setSources((current) => [source, ...current.filter((item) => item.id !== source.id)]);
      setSelectedSourceIds((current) => [...new Set([...current, source.id])]);
      setNotice(`Uploaded document indexed as a source: ${source.title}`);
    } catch (sourceError) {
      setError(sourceError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async (event) => {
    event.preventDefault();
    if (selectedSourceIds.length === 0) {
      setError('Select at least one source with extracted evidence.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const draft = await createDistrictContentDraft(accessToken, {
        district_code: districtCode,
        content_type: contentType,
        language,
        source_ids: selectedSourceIds
      });
      setDrafts((current) => statusFilter === 'all' || statusFilter === 'pending'
        ? [draft, ...current]
        : current);
      setNotice('AI draft created for human review. It is not public until approved.');
    } catch (generationError) {
      setError(generationError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (draft, action) => {
    const notes = reviewNotes[draft.id]?.trim() || '';
    if (['rejected', 'changes_requested'].includes(action) && !notes) {
      setError('Add a reason before returning or rejecting this draft.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const reviewed = await reviewDistrictContentDraft(accessToken, draft.id, { action, notes });
      setDrafts((current) => {
        const remaining = current.filter((item) => item.id !== reviewed.id);
        return statusFilter === 'all' || statusFilter === reviewed.status
          ? [reviewed, ...remaining]
          : remaining;
      });
      setNotice(action === 'approved'
        ? 'Draft approved and published to the public district map.'
        : action === 'changes_requested'
          ? 'Changes requested. The current content remains unpublished.'
          : 'Draft rejected and kept out of the public map.');
      if (action === 'approved') {
        window.dispatchEvent(new CustomEvent('bd-geointel:district-content-updated'));
      }
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevision = async (draft) => {
    const values = revisionValues[draft.id] || draft;
    const evidenceIds = [...new Set(draft.citations.map((citation) => citation.evidence_id))];
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const revision = await reviseDistrictContentDraft(accessToken, draft.id, {
        title: values.title,
        body: values.body,
        event_date: draft.content_type === 'event' ? values.event_date : null,
        date_precision: draft.content_type === 'event' ? values.date_precision : null,
        evidence_ids: evidenceIds
      });
      setDrafts((current) => statusFilter === 'all' || statusFilter === revision.status
        ? [revision, ...current]
        : current);
      setNotice(`Revision ${revision.version} submitted as a new review item.`);
    } catch (revisionError) {
      setError(revisionError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (draft) => {
    const reason = reviewNotes[draft.id]?.trim() || '';
    if (!reason) {
      setError('Add a reason before withdrawing published content.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const withdrawn = await withdrawDistrictContentDraft(accessToken, draft.id, reason);
      setDrafts((current) => {
        const remaining = current.filter((item) => item.id !== withdrawn.id);
        return statusFilter === 'all' || statusFilter === withdrawn.status
          ? [withdrawn, ...remaining]
          : remaining;
      });
      window.dispatchEvent(new CustomEvent('bd-geointel:district-content-updated'));
      setNotice('Published content withdrawn from the public district map.');
    } catch (withdrawError) {
      setError(withdrawError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySource = async (source, action) => {
    const notes = reviewNotes[`source:${source.id}`]?.trim() || '';
    if (action === 'rejected' && !notes) {
      setError('Add a rejection reason before rejecting a source.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const verified = await verifyIntelligenceSource(accessToken, source.id, {
        action,
        notes: notes || null
      });
      setSources((current) => current.map((item) => item.id === verified.id ? verified : item));
      setNotice(action === 'verified'
        ? 'Source verified and eligible for evidence citations.'
        : 'Source rejected and removed from eligible evidence.');
    } catch (verificationError) {
      setError(verificationError.message);
    } finally {
      setBusy(false);
    }
  };

  if (!accessToken) return null;

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">District intelligence sources &amp; review</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Add public URLs or extracted documents, then create cited English or Bangla drafts.
            BBS and government primary sources are preferred; Wikipedia is secondary.
          </p>
        </div>
        <button type="button" onClick={() => refresh().catch((loadError) => setError(loadError.message))} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50">
          <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
        </button>
      </header>

      {canSubmit && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleUrlIngest} className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <h3 className="text-xs font-semibold text-slate-100">Add a public source URL</h3>
            <label className="block text-xs text-slate-400">
              HTTP(S) page or report link
              <input required type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://bbs.gov.bd/..." className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-400">
                Source title (optional)
                <input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
              </label>
              <label className="text-xs text-slate-400">
                Publisher (optional)
                <input value={organization} onChange={(event) => setOrganization(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
              </label>
            </div>
            <label className="block text-xs text-slate-400">
              Source priority
              <select value={sourceTier} onChange={(event) => setSourceTier(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                <option value="primary">Primary (BBS / government)</option>
                <option value="secondary">Secondary (e.g. Wikipedia)</option>
                <option value="unspecified">Unspecified</option>
              </select>
            </label>
            <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
              {busy ? 'Processing…' : 'Fetch and index source'}
            </button>
            <p className="text-[11px] leading-5 text-slate-500">Private/local network addresses are blocked. Supports HTML, PDF, DOCX, XLSX, and CSV links up to 5 MiB.</p>
          </form>

          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <h3 className="text-xs font-semibold text-slate-100">Use an uploaded document</h3>
            <label className="block text-xs text-slate-400">
              Extracted upload
              <select value={fileId} onChange={(event) => setFileId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                <option value="">Select an extracted file</option>
                {extractedFiles.map((file) => <option key={file.id} value={file.id}>{file.original_name}</option>)}
              </select>
            </label>
            <button type="button" onClick={handleFileSource} disabled={busy || !fileId} className="min-h-10 rounded-lg border border-slate-700 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">
              Index extracted document
            </button>
            <p className="text-[11px] leading-5 text-slate-500">Documents must finish extraction in the upload workspace before their evidence can be cited.</p>
          </div>
        </div>
      )}

      {canSubmit && (
        <form onSubmit={handleGenerate} className="space-y-3 rounded-lg border border-emerald-500/20 bg-emerald-950/10 p-4">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            <Sparkles className="h-4 w-4 text-emerald-300" aria-hidden="true" /> Create a source-grounded draft
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-400">
              District
              <select required value={districtCode} onChange={(event) => setDistrictCode(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                {districts.map((district) => <option key={district.code} value={district.code}>{district.name} · BBS {district.code}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Draft type
              <select value={contentType} onChange={(event) => setContentType(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                {CONTENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Language
              <select value={language} onChange={(event) => setLanguage(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-xs text-slate-400">Citable sources (select one or more)</legend>
            {sources.length === 0 ? <p className="text-xs text-slate-500">No indexed sources yet.</p> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {sources.map((source) => (
                  <div key={source.id} className="rounded-lg border border-slate-800 px-3 py-2 text-xs text-slate-200">
                    {source.verification_status === 'verified' ? (
                      <label className="flex min-h-8 items-center gap-2">
                        <input type="checkbox" checked={selectedSourceIds.includes(source.id)} onChange={(event) => setSelectedSourceIds((current) =>
                          event.target.checked
                            ? [...new Set([...current, source.id])]
                            : current.filter((id) => id !== source.id)
                        )} className="h-4 w-4 accent-emerald-400" />
                        <span className="min-w-0 flex-1 truncate">{source.title}</span>
                      </label>
                    ) : (
                      <p className="truncate">{source.title}</p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                      <span>{source.source_tier}</span>
                      <span>{source.verification_status}</span>
                      <span>{source.health_status}</span>
                      {source.http_status && <span>HTTP {source.http_status}</span>}
                    </div>
                    {canVerifySources && source.verification_status === 'unverified' && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <input
                          aria-label={`Review notes for ${source.title}`}
                          value={reviewNotes[`source:${source.id}`] || ''}
                          onChange={(event) => setReviewNotes((current) => ({
                            ...current,
                            [`source:${source.id}`]: event.target.value
                          }))}
                          placeholder="Verification or rejection notes"
                          className="min-h-9 min-w-48 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2"
                        />
                        <button type="button" onClick={() => handleVerifySource(source, 'verified')} disabled={busy} className="min-h-9 rounded-lg border border-emerald-500/30 px-2 text-emerald-200">
                          Verify
                        </button>
                        <button type="button" onClick={() => handleVerifySource(source, 'rejected')} disabled={busy} className="min-h-9 rounded-lg border border-rose-500/30 px-2 text-rose-200">
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </fieldset>
          <button type="submit" disabled={busy || !districtCode || selectedSourceIds.length === 0} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
            Generate draft for review
          </button>
          <p className="text-[11px] text-slate-500">No source content is published automatically. AI provider credentials are configured only on the backend.</p>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-100">District content lifecycle ({drafts.length})</h3>
            <p className="mt-1 text-[11px] text-slate-500">Each revision and review decision is retained in the audit history.</p>
          </div>
          <label className="text-xs text-slate-400">
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="ml-2 min-h-9 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white">
              {['pending', 'changes_requested', 'published', 'rejected', 'superseded', 'withdrawn', 'all'].map((status) =>
                <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
              )}
            </select>
          </label>
        </div>
        {drafts.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-950/40 p-4 text-xs text-slate-500">No district content in this status.</p>
        ) : drafts.map((draft) => (
          <article key={draft.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-white">{draft.title}</h4>
                <p className="mt-1 text-[11px] text-slate-400">
                  BBS {draft.district_code} · {draft.content_type} · {draft.language.toUpperCase()}
                  {' · '}v{draft.version}
                  {draft.event_date ? ` · ${draft.event_date} (${draft.date_precision} precision)` : ''}
                </p>
              </div>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">{draft.status}</span>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-200">{draft.body}</p>
            {draft.previous_version_id && <p className="mt-2 text-[10px] text-slate-500">Previous version: {draft.previous_version_id}</p>}
            {draft.supersedes_content_id && <p className="mt-1 text-[10px] text-slate-500">Supersedes published version: {draft.supersedes_content_id}</p>}
            {draft.withdrawal_reason && <p className="mt-2 text-xs text-rose-200">Withdrawal reason: {draft.withdrawal_reason}</p>}
            <div className="mt-3 space-y-2">
              {draft.citations.map((citation) => (
                <blockquote key={citation.evidence_id} className="rounded-lg border-l-2 border-emerald-500/60 bg-slate-900 px-3 py-2 text-xs text-slate-400">
                  <p>{citation.quote}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {citation.source.title}
                    {citation.source.organization ? ` · ${citation.source.organization}` : ''}
                    {citation.page_number ? ` · page ${citation.page_number}` : ''}
                    {citation.sheet_name ? ` · ${citation.sheet_name}` : ''}
                    {citation.source.url ? ` · ${citation.source.url}` : ''}
                  </p>
                </blockquote>
              ))}
            </div>
            {canSubmit && draft.status === 'changes_requested' && (
              <div className="mt-3 space-y-2 rounded-lg border border-indigo-500/20 bg-indigo-950/10 p-3">
                <p className="text-xs font-semibold text-indigo-200">Revise and resubmit</p>
                <input aria-label="Revised title" value={(revisionValues[draft.id] || draft).title}
                  onChange={(event) => setRevisionValues((current) => ({ ...current, [draft.id]: { ...(current[draft.id] || draft), title: event.target.value } }))}
                  className="min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-white" />
                <textarea aria-label="Revised content" rows={4} value={(revisionValues[draft.id] || draft).body}
                  onChange={(event) => setRevisionValues((current) => ({ ...current, [draft.id]: { ...(current[draft.id] || draft), body: event.target.value } }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                {draft.content_type === 'event' && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs text-slate-400">Event date
                      <input type="date" value={(revisionValues[draft.id] || draft).event_date || ''}
                        onChange={(event) => setRevisionValues((current) => ({ ...current, [draft.id]: { ...(current[draft.id] || draft), event_date: event.target.value } }))}
                        className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-white" />
                    </label>
                    <label className="text-xs text-slate-400">Date precision
                      <select value={(revisionValues[draft.id] || draft).date_precision || 'day'}
                        onChange={(event) => setRevisionValues((current) => ({ ...current, [draft.id]: { ...(current[draft.id] || draft), date_precision: event.target.value } }))}
                        className="mt-1 min-h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-white">
                        <option value="year">Year</option><option value="month">Month</option><option value="day">Day</option>
                      </select>
                    </label>
                  </div>
                )}
                <button type="button" onClick={() => handleRevision(draft)} disabled={busy || !draft.citations.length} className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">Submit new version for review</button>
              </div>
            )}
            {canReview && (draft.status === 'pending' || draft.status === 'published') && (
              <div className="mt-3 space-y-2">
                {(draft.status === 'pending' || draft.status === 'published') && (
                  <textarea aria-label={draft.status === 'published' ? 'Withdrawal reason' : 'Review notes'}
                    rows={2} value={reviewNotes[draft.id] || ''}
                    onChange={(event) => setReviewNotes((current) => ({ ...current, [draft.id]: event.target.value }))}
                    placeholder={draft.status === 'published' ? 'Reason required to withdraw.' : 'Required to request changes or reject; optional for approval.'}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                )}
                <div className="flex flex-wrap gap-2">
                  {draft.status === 'pending' && <>
                    <button type="button" onClick={() => handleReview(draft, 'approved')} disabled={busy} className="min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">Approve &amp; publish</button>
                    <button type="button" onClick={() => handleReview(draft, 'changes_requested')} disabled={busy || !reviewNotes[draft.id]?.trim()} className="min-h-10 rounded-lg border border-amber-500/30 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-50">Request changes</button>
                    <button type="button" onClick={() => handleReview(draft, 'rejected')} disabled={busy || !reviewNotes[draft.id]?.trim()} className="min-h-10 rounded-lg border border-rose-500/30 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/10 disabled:opacity-50">Reject</button>
                  </>}
                  {draft.status === 'published' && <button type="button" onClick={() => handleWithdraw(draft)} disabled={busy || !reviewNotes[draft.id]?.trim()} className="min-h-10 rounded-lg border border-rose-500/30 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/10 disabled:opacity-50">Withdraw publication</button>}
                </div>
              </div>
            )}
          </article>
        ))}
      </div>

      {(error || notice) && (
        <div>
          {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}</p>}
          {notice && <p role="status" className="mt-2 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {notice}</p>}
        </div>
      )}
      {!canSubmit && !canReview && <p className="text-xs text-amber-200">Your account is not assigned a data submission or review role.</p>}
      <p className="flex items-center gap-2 text-[10px] text-slate-500"><FileText className="h-3 w-3" aria-hidden="true" /> Draft generation requires configured backend AI credentials; unavailable providers return an explicit error.</p>
    </section>
  );
}
