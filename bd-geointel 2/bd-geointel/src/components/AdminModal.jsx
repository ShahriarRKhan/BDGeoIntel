import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Shield, X } from 'lucide-react';
import {
  createBulkDistrictClaims,
  createDistrictClaim,
  listDistrictClaims,
  listIntelligenceAttributes,
  listIntelligenceDistricts,
  reviewDistrictClaim,
  withdrawDistrictObservation
} from '../lib/intelligenceApi';

const PREDEFINED_KEYS = new Set([
  'population',
  'literacy_rate',
  'area_km2',
  'population_density',
  'upazilas_count'
]);

export default function AdminModal({
  isOpen,
  onClose,
  accessToken,
  account
}) {
  const dialogRef = useRef(null);
  const [districtOptions, setDistrictOptions] = useState([]);
  const [attributeOptions, setAttributeOptions] = useState([]);
  const [claims, setClaims] = useState([]);
  const [districtId, setDistrictId] = useState('');
  const [attributeId, setAttributeId] = useState('');
  const [value, setValue] = useState('');
  const [periodYear, setPeriodYear] = useState(String(new Date().getFullYear()));
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [quotation, setQuotation] = useState('');
  const [pageNumber, setPageNumber] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});
  const [bulkJson, setBulkJson] = useState('{"claims":[]}');
  const [bulkConflicts, setBulkConflicts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const accountRoles = new Set(account?.roles || []);
  const canCreate = accountRoles.has('Super Admin') || accountRoles.has('Data Manager');
  const canReview = accountRoles.has('Super Admin') || accountRoles.has('Reviewer');

  const load = async () => {
    if (!isOpen) return;
    try {
      const [backendDistricts, attributes] = await Promise.all([
        listIntelligenceDistricts(),
        listIntelligenceAttributes()
      ]);
      setDistrictOptions(backendDistricts);
      const numericAttributes = attributes.filter((attribute) =>
        attribute.value_type === 'integer' || attribute.value_type === 'number'
      );
      setAttributeOptions(numericAttributes);
      setDistrictId((current) => current || backendDistricts[0]?.id || '');
      setAttributeId((current) => current || numericAttributes[0]?.id || '');
      if (accessToken) {
        setClaims(await listDistrictClaims(accessToken));
      }
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    load();
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.querySelector('button, select, input')?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [isOpen, accessToken]);

  if (!isOpen) return null;

  const selectedAttribute = attributeOptions.find((attribute) => attribute.id === attributeId);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let parsedValue = value;
      if (selectedAttribute?.value_type === 'integer' || selectedAttribute?.value_type === 'number') {
        parsedValue = Number(value);
        if (!Number.isFinite(parsedValue)) throw new Error('Enter a valid numeric value.');
      }
      if (selectedAttribute?.value_type === 'boolean') {
        parsedValue = value === 'true';
      }
      const created = await createDistrictClaim(accessToken, {
        district_id: districtId,
        attribute_id: attributeId,
        value: parsedValue,
        period_year: Number(periodYear),
        source_title: sourceTitle.trim() || null,
        source_url: sourceUrl.trim(),
        evidence: [{
          quotation: quotation.trim(),
          page_number: pageNumber ? Number(pageNumber) : null
        }]
      });
      setNotice('Candidate observation submitted for review.');
      setValue('');
      setQuotation('');
      setPageNumber('');
      setClaims((current) => [created, ...current]);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setBulkConflicts([]);
    try {
      const payload = JSON.parse(bulkJson);
      const result = await createBulkDistrictClaims(accessToken, payload);
      setBulkConflicts(result.conflicts || []);
      setClaims((current) => [...(result.created || []), ...current]);
      setNotice(
        `${result.created.length} bulk candidate observations submitted; ${result.conflicts.length} conflicts flagged.`
      );
    } catch (submitError) {
      setError(submitError instanceof SyntaxError
        ? 'Bulk JSON is invalid. Provide a valid {"claims":[...]} document.'
        : submitError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (claimId, action) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const reviewed = await reviewDistrictClaim(accessToken, claimId, {
        action,
        notes: reviewNotes[claimId]?.trim() || (action === 'approved' ? 'Approved for publication.' : '')
      });
      setClaims((current) => current.map((claim) => claim.id === reviewed.id ? reviewed : claim));
      setNotice(action === 'approved' ? 'Observation published.' : 'Observation rejected.');
      if (action === 'approved') {
        window.dispatchEvent(new CustomEvent('bd-geointel:district-content-updated'));
      }
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (claim) => {
    const reason = reviewNotes[claim.id]?.trim() || '';
    if (!reason) {
      setError('Add a reason before withdrawing a published observation.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await withdrawDistrictObservation(accessToken, claim.published_observation_id, reason);
      setClaims((current) => current.map((item) => item.id === claim.id
        ? { ...item, published_observation_status: 'withdrawn' }
        : item));
      window.dispatchEvent(new CustomEvent('bd-geointel:district-content-updated'));
      setNotice('Numeric observation withdrawn from the public district map.');
    } catch (withdrawError) {
      setError(withdrawError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="district-review-title" tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 p-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-500/30 bg-emerald-600/20 text-emerald-400">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <h3 id="district-review-title" className="text-sm font-bold text-white">Numeric observation review</h3>
              <p className="text-[11px] text-slate-400">Submit source-backed statistics for approval and publication to the map and Copilot.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close district review"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid overflow-y-auto gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.75fr)]">
          {error && (
            <p role="alert" className="lg:col-span-2 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4" /> {error}
            </p>
          )}
          {notice && (
            <p role="status" className="lg:col-span-2 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4" /> {notice}
            </p>
          )}

          {canCreate ? (
            <>
            <form onSubmit={handleSubmit} className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">New candidate observation</h4>
              <label className="block text-xs text-slate-300">
                District
                <select value={districtId} onChange={(event) => setDistrictId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white">
                  {districtOptions.map((district) => (
                    <option key={district.id} value={district.id}>{district.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-slate-300">
                Numeric statistic
                <select value={attributeId} onChange={(event) => setAttributeId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white">
                  {attributeOptions.map((attribute) => (
                    <option key={attribute.id} value={attribute.id}>
                      {attribute.name}{PREDEFINED_KEYS.has(attribute.key) ? '' : ' (custom)'}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-slate-300">
                  Value
                  {selectedAttribute?.value_type === 'boolean' ? (
                    <select value={value} onChange={(event) => setValue(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white">
                      <option value="">Select</option><option value="true">True</option><option value="false">False</option>
                    </select>
                  ) : (
                    <input type={selectedAttribute?.value_type === 'number' || selectedAttribute?.value_type === 'integer' ? 'number' : 'text'}
                      required value={value} onChange={(event) => setValue(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
                  )}
                </label>
                <label className="block text-xs text-slate-300">
                  Observation year
                  <input type="number" min="1900" max="2100" required value={periodYear}
                    onChange={(event) => setPeriodYear(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
                </label>
              </div>
              <label className="block text-xs text-slate-300">
                Source title or document name
                <input required value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
              </label>
              <label className="block text-xs text-slate-300">
                Source URL
                <input required type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
              </label>
              <label className="block text-xs text-slate-300">
                Supporting quotation or extracted-text evidence
                <textarea required rows={3} value={quotation} onChange={(event) => setQuotation(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
              </label>
              <label className="block text-xs text-slate-300">
                Page number (optional)
                <input type="number" min="1" value={pageNumber} onChange={(event) => setPageNumber(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-xs text-white" />
              </label>
              {attributeOptions.length === 0 && <p role="status" className="text-xs text-amber-200">Create a numeric attribute with a unit before submitting observations.</p>}
              <button type="submit" disabled={busy || attributeOptions.length === 0}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Submit for review
              </button>
            </form>
            <form onSubmit={handleBulkSubmit} className="mt-4 space-y-3 border-t border-slate-800 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Bulk candidate import</h4>
              <p className="text-[10px] leading-4 text-slate-500">Submit up to 500 explicit claim objects as JSON. Imports are all-or-nothing; conflicts remain pending for review.</p>
              <textarea
                aria-label="Bulk claims JSON"
                rows={8}
                value={bulkJson}
                onChange={(event) => setBulkJson(event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-[10px] text-white"
              />
              {bulkConflicts.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] text-amber-200">
                  {bulkConflicts.map((conflict) => (
                    <p key={`${conflict.existing_claim_id}-${conflict.period_year}`}>
                      {conflict.period_year}: existing {String(conflict.existing_value)}, incoming {String(conflict.incoming_value)}
                    </p>
                  ))}
                </div>
              )}
              <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center rounded-lg border border-indigo-500/40 px-4 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/10 disabled:opacity-50">
                Import candidate batch
              </button>
            </form>
            </>
          ) : (
            <p className="text-xs text-slate-400">Your role can review published data but cannot create candidate observations.</p>
          )}

          <aside className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Candidate observations</h4>
            {claims.length === 0 ? (
              <p className="rounded-lg border border-slate-800 px-3 py-5 text-center text-xs text-slate-500">No candidates.</p>
            ) : claims.slice(0, 30).map((claim) => (
              <article key={claim.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    {claim.district_name || 'District'} · {claim.attribute_name || 'Statistic'}: {String(claim.value)}
                    {claim.unit_symbol ? ` ${claim.unit_symbol}` : ''}
                    {claim.period_start ? ` · ${claim.period_start.slice(0, 4)}` : ''}
                  </span>
                  <span className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">{claim.status}</span>
                </div>
                <p className="mt-2 text-[10px] text-slate-400">
                  {claim.source_title || 'Source not supplied'}
                  {claim.source_url && <> · <a href={claim.source_url} target="_blank" rel="noreferrer" className="text-sky-300 underline">Open source</a></>}
                </p>
                {claim.evidence?.map((evidence, index) => (
                  <blockquote key={`${claim.id}-evidence-${index}`} className="mt-2 border-l-2 border-emerald-500/50 pl-2 text-[10px] leading-5 text-slate-400">
                    “{evidence.quotation}”
                    {evidence.page_number && ` · page ${evidence.page_number}`}
                    {evidence.sheet_name && ` · ${evidence.sheet_name}`}
                    {evidence.cell_coordinate && ` · ${evidence.cell_coordinate}`}
                  </blockquote>
                ))}
                {canReview && claim.status === 'pending' && claim.submitted_by_id !== account?.id && (
                  <div className="mt-3 space-y-2">
                    <textarea aria-label="Review notes" rows={2} value={reviewNotes[claim.id] || ''}
                      onChange={(event) => setReviewNotes((current) => ({ ...current, [claim.id]: event.target.value }))}
                      placeholder="Required if rejecting; explain evidence issues."
                      className="w-full rounded-md border border-slate-700 bg-slate-900 p-2 text-[10px] text-white" />
                    <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => handleReview(claim.id, 'approved')}
                      className="flex-1 rounded-md bg-emerald-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-emerald-500">
                      Approve
                    </button>
                    <button type="button" disabled={busy || !reviewNotes[claim.id]?.trim()} onClick={() => handleReview(claim.id, 'rejected')}
                      className="flex-1 rounded-md border border-rose-500/40 px-2 py-1.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/10">
                      Reject
                    </button>
                    </div>
                  </div>
                )}
                {canReview && claim.published_observation_status === 'published' && claim.published_observation_id && (
                  <div className="mt-3 space-y-2">
                    <textarea aria-label="Observation withdrawal reason" rows={2}
                      value={reviewNotes[claim.id] || ''}
                      onChange={(event) => setReviewNotes((current) => ({ ...current, [claim.id]: event.target.value }))}
                      placeholder="Required reason for removing this published statistic."
                      className="w-full rounded-md border border-slate-700 bg-slate-900 p-2 text-[10px] text-white" />
                    <button type="button" disabled={busy || !reviewNotes[claim.id]?.trim()} onClick={() => handleWithdraw(claim)}
                      className="min-h-9 w-full rounded-md border border-rose-500/40 px-2 py-1.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50">
                      Withdraw published statistic
                    </button>
                  </div>
                )}
              </article>
            ))}
          </aside>
        </div>
      </div>
    </div>
  );
}
