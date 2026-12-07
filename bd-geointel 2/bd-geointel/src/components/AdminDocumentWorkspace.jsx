import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  LoaderCircle,
  RefreshCcw,
  RotateCcw,
  Trash2,
  UploadCloud,
  X
} from 'lucide-react';
import {
  cancelFileExtraction,
  createUploadBatch,
  deleteUploadedFile,
  downloadUploadedFile,
  downloadProviderOutput,
  getExtractedContent,
  getProviderCapabilities,
  getProviderJobs,
  getUploadBatch,
  listUploadBatches,
  requestProviderOcr,
  requestProviderSummary,
  retryUploadBatch
} from '../lib/uploadApi';

const ACCEPTED_FILES = '.pdf,.docx,.xlsx,.csv';
const MAX_FILES = 10;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / (1024 ** unitIndex)).toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDate(value) {
  if (!value) return 'Not completed';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

function statusTone(status) {
  if (status === 'completed' || status === 'review') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (status === 'failed' || status === 'rejected') return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  if (status === 'processing' || status === 'queued') return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
  if (status === 'cancelled') return 'border-slate-600 bg-slate-800 text-slate-400';
  return 'border-slate-700 bg-slate-800 text-slate-300';
}

export default function AdminDocumentWorkspace({
  accessToken,
  account
}) {
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');
  const [files, setFiles] = useState([]);
  const [extractedContent, setExtractedContent] = useState([]);
  const [providerJobs, setProviderJobs] = useState([]);
  const [providerCapabilities, setProviderCapabilities] = useState(null);
  const [contentSearch, setContentSearch] = useState('');
  const [contentTypeFilter, setContentTypeFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fileToDelete, setFileToDelete] = useState(null);
  const fileInputRef = useRef(null);
  const uploadControllerRef = useRef(null);

  const selectedBatch = useMemo(
    () => batches.find((batch) => batch.id === selectedBatchId) || null,
    [batches, selectedBatchId]
  );
  const selectedFile = useMemo(
    () => selectedBatch?.files.find((file) => file.id === selectedFileId) || null,
    [selectedBatch, selectedFileId]
  );
  const accountRoles = new Set(account?.roles || []);
  const canUpload = accountRoles.has('Super Admin') || accountRoles.has('Data Manager');
  const canRetry = accountRoles.has('Super Admin') ||
    accountRoles.has('Data Manager') ||
    accountRoles.has('Reviewer');
  const canManageFiles = accountRoles.has('Super Admin') || accountRoles.has('Data Manager');
  const selectedFileIsPdf = selectedFile?.original_name?.toLowerCase().endsWith('.pdf');
  const visibleExtractedContent = useMemo(() => {
    const query = contentSearch.trim().toLowerCase();
    return extractedContent.filter((segment) => {
      if (contentTypeFilter !== 'all' && segment.content_type !== contentTypeFilter) return false;
      if (!query) return true;
      return [
        segment.content_text,
        segment.content_type,
        segment.page_number,
        segment.sheet_name,
        segment.cell_coordinate
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [contentSearch, contentTypeFilter, extractedContent]);
  const visibleOcrPages = useMemo(() => {
    const query = contentSearch.trim().toLowerCase();
    return providerJobs
      .filter((job) => job.operation === 'ocr' && job.status === 'completed')
      .flatMap((job) => (job.result_json?.pages || [])
        .filter((page) =>
          (contentTypeFilter === 'all' || contentTypeFilter === 'ocr_page') &&
          (!query || `${page.page_number} ${page.text}`.toLowerCase().includes(query))
        )
        .map((page) => ({ ...page, job_id: job.id })));
  }, [contentSearch, contentTypeFilter, providerJobs]);

  const refresh = async (token = accessToken) => {
    if (!token) return;
    const nextBatches = await listUploadBatches(token);
    setBatches(nextBatches);
  };

  useEffect(() => () => uploadControllerRef.current?.abort(), []);

  useEffect(() => {
    if (!accessToken) return undefined;
    let active = true;
    const load = async () => {
      try {
        const nextBatches = await listUploadBatches(accessToken);
        if (active) setBatches(nextBatches);
      } catch (loadError) {
        if (active) setError(loadError.message);
      }
    };
    load();
    return () => { active = false; };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return undefined;
    let active = true;
    getProviderCapabilities(accessToken)
      .then((capabilities) => {
        if (active) setProviderCapabilities(capabilities);
      })
      .catch((capabilityError) => {
        if (active) setError(capabilityError.message);
      });
    return () => { active = false; };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return undefined;
    const hasPendingJob = batches.some((batch) =>
      batch.files.some((file) => file.jobs.some((job) =>
        ['queued', 'processing'].includes(job.status)
      ))
    );
    if (!hasPendingJob) return undefined;
    const timer = window.setInterval(() => {
      refresh(accessToken).catch((pollError) => setError(pollError.message));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [accessToken, batches]);

  useEffect(() => {
    if (!selectedBatchId || !batches.some((batch) => batch.id === selectedBatchId)) {
      setSelectedBatchId(batches[0]?.id || '');
    }
  }, [batches, selectedBatchId]);

  useEffect(() => {
    if (!selectedBatch) {
      if (selectedFileId) setSelectedFileId('');
      return;
    }
    if (!selectedFileId || !selectedBatch.files.some((file) => file.id === selectedFileId)) {
      setSelectedFileId(selectedBatch.files[0]?.id || '');
    }
  }, [selectedBatch, selectedFileId]);

  useEffect(() => {
    if (!accessToken || !selectedFileId) {
      setExtractedContent([]);
      setProviderJobs([]);
      return undefined;
    }
    let active = true;
    const loadContent = async () => {
      setExtractedContent([]);
      setProviderJobs([]);
      try {
        const content = await getExtractedContent(accessToken, selectedFileId);
        if (active) setExtractedContent(content);
      } catch (contentError) {
        if (active) setError(contentError.message);
      }
      try {
        const jobs = await getProviderJobs(accessToken, selectedFileId);
        if (active) setProviderJobs(jobs);
      } catch (jobsError) {
        if (active) setError(jobsError.message);
      }
    };
    const job = selectedFile?.jobs?.find((candidate) => candidate.status === 'completed');
    if (job) loadContent();
    return () => { active = false; };
  }, [accessToken, selectedFileId, selectedFile]);

  useEffect(() => {
    if (!accessToken || !selectedFileId ||
      !providerJobs.some((job) => ['queued', 'processing'].includes(job.status))) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      getProviderJobs(accessToken, selectedFileId)
        .then(setProviderJobs)
        .catch((jobsError) => setError(jobsError.message));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [accessToken, selectedFileId, providerJobs]);

  const validateFiles = (incomingFiles) => {
    const acceptedExtension = /\.(pdf|docx|xlsx|csv)$/i;
    const combined = [...files, ...incomingFiles];
    if (combined.length > MAX_FILES) return 'A batch can contain at most 10 files.';
    const invalid = combined.find((file) =>
      !acceptedExtension.test(file.name) || file.size <= 0 || file.size > MAX_FILE_BYTES
    );
    if (invalid) {
      if (!acceptedExtension.test(invalid.name)) return 'Only PDF, DOCX, XLSX, and CSV files are accepted.';
      if (invalid.size <= 0) return `${invalid.name} is empty.`;
      return `${invalid.name} is larger than 25 MiB.`;
    }
    return '';
  };

  const addFiles = (incomingFiles) => {
    const validationError = validateFiles(incomingFiles);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setFiles((current) => [
      ...current,
      ...incomingFiles
    ].filter((file, index, all) =>
      all.findIndex((candidate) => candidate.name === file.name && candidate.size === file.size) === index
    ));
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!accessToken) {
      setError('Sign in with a backend account before uploading.');
      return;
    }
    if (files.length === 0) {
      setError('Select at least one document.');
      return;
    }
    const controller = new AbortController();
    uploadControllerRef.current = controller;
    setBusy(true);
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const created = await createUploadBatch(accessToken, files, {
        signal: controller.signal
      });
      setFiles([]);
      setSelectedBatchId(created.id);
      setSelectedFileId(created.files[0]?.id || '');
      setNotice(`Upload batch created with ${created.files.length} file${created.files.length === 1 ? '' : 's'}.`);
      await refresh(accessToken);
    } catch (uploadError) {
      if (controller.signal.aborted) {
        setNotice('Upload cancelled. Refresh history to check whether the server accepted the files before cancellation.');
        try {
          await refresh(accessToken);
        } catch (refreshError) {
          setError(refreshError.message);
        }
      } else {
        setError(uploadError.message);
      }
    } finally {
      if (uploadControllerRef.current === controller) uploadControllerRef.current = null;
      setUploading(false);
      setBusy(false);
    }
  };

  const handleCancelUpload = () => {
    uploadControllerRef.current?.abort();
  };

  const handleCancelExtraction = async (file) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updatedBatch = await cancelFileExtraction(accessToken, file.id);
      setBatches((current) => current.map((batch) =>
        batch.id === updatedBatch.id ? updatedBatch : batch
      ));
      setNotice(`Extraction cancelled for ${file.original_name}. The uploaded file remains available until deleted.`);
    } catch (cancelError) {
      setError(cancelError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFile = async () => {
    if (!fileToDelete) return;
    const file = fileToDelete;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteUploadedFile(accessToken, file.id);
      if (selectedFileId === file.id) {
        setSelectedFileId('');
        setExtractedContent([]);
      }
      await refresh(accessToken);
      setFileToDelete(null);
      setNotice(`${file.original_name} was deleted.`);
    } catch (deleteError) {
      setError(deleteError.message);
      setFileToDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRetry = async (batchId) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const retried = await retryUploadBatch(accessToken, batchId);
      setNotice('Failed extraction jobs were requeued.');
      setBatches((current) => current.map((batch) =>
        batch.id === retried.id ? retried : batch
      ));
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (file) => {
    setError('');
    setNotice('');
    try {
      await downloadUploadedFile(accessToken, file.id, file.original_name);
    } catch (downloadError) {
      setError(downloadError.message);
    }
  };

  const handleProviderRequest = async (operation) => {
    if (!selectedFile || !accessToken) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const job = operation === 'ocr'
        ? await requestProviderOcr(accessToken, selectedFile.id)
        : await requestProviderSummary(accessToken, selectedFile.id);
      setProviderJobs((current) => [job, ...current]);
      setNotice(
        `${operation === 'ocr' ? 'OCR' : 'AI summary'} queued for ${job.page_count} page(s); `
        + `estimated ${job.estimated_credits} credits.`
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleProviderDownload = async (job) => {
    setError('');
    setNotice('');
    try {
      await downloadProviderOutput(accessToken, job.id, job.output_filename);
    } catch (downloadError) {
      setError(downloadError.message);
    }
  };

  const handleExportEvidence = () => {
    if (!selectedFile) return;
    const evidence = [
      ...visibleExtractedContent.map((segment) => ({
        source_file: selectedFile.original_name,
        content_type: segment.content_type,
        page_number: segment.page_number,
        sheet_name: segment.sheet_name,
        cell_coordinate: segment.cell_coordinate,
        evidence_text: segment.content_text,
        review_status: 'unreviewed'
      })),
      ...visibleOcrPages.map((page) => ({
        source_file: selectedFile.original_name,
        content_type: 'ocr_page',
        page_number: page.page_number,
        evidence_text: page.text,
        review_status: 'unreviewed'
      }))
    ];
    const blob = new Blob([JSON.stringify({
      source_file: selectedFile.original_name,
      evidence
    }, null, 2)], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `${selectedFile.original_name.replace(/\.[^.]+$/, '')}_evidence.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleRefresh = async () => {
    setBusy(true);
    setError('');
    try {
      await refresh();
      if (selectedBatchId) {
        const current = await getUploadBatch(accessToken, selectedBatchId);
        setBatches((batchList) => batchList.map((batch) =>
          batch.id === current.id ? current : batch
        ));
      }
      setNotice('Status refreshed.');
    } catch (refreshError) {
      setError(refreshError.message);
    } finally {
      setBusy(false);
    }
  };

  if (!accessToken) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-sm font-semibold text-white">Session unavailable</h2>
        <p role="alert" className="mt-2 text-xs leading-5 text-rose-200">
          This admin view requires a valid backend-authenticated session. Sign out and sign in again.
        </p>
      </section>
    );
  }

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]">
      <div className="space-y-4">
        {canUpload && <form onSubmit={handleUpload} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Upload documents</h2>
              <p className="mt-1 text-xs text-slate-400">PDF, DOCX, XLSX or CSV · 1–10 files · 25 MiB each. PDFs use Docling; scanned-page OCR is optional.</p>
            </div>
            <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] text-slate-400">
              Signed in as {account?.display_name || account?.name || 'admin'}
            </span>
          </div>

          <div
            onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!busy) addFiles(Array.from(event.dataTransfer.files || []));
            }}
            className={`mt-4 grid min-h-44 place-items-center rounded-xl border border-dashed p-6 text-center transition ${dragging ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-700 bg-slate-950/40 hover:border-slate-600'}`}
          >
            <input ref={fileInputRef} type="file" accept={ACCEPTED_FILES} multiple disabled={busy} className="hidden" onChange={(event) => addFiles(Array.from(event.target.files || []))} />
            <div>
              <UploadCloud className="mx-auto h-7 w-7 text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">Drop documents here</p>
              <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="mt-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">
                Choose files
              </button>
            </div>
          </div>

          {files.length > 0 && (
            <div className="mt-3 space-y-2">
              {files.map((file, index) => (
                <div key={`${file.name}-${file.size}-${index}`} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-slate-200">{file.name}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">{formatBytes(file.size)}</p>
                  </div>
                  <button type="button" disabled={busy} aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-white disabled:opacity-50">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {uploading ? (
            <button type="button" onClick={handleCancelUpload} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 text-sm font-semibold text-rose-200 hover:bg-rose-500/20">
              <Ban className="h-4 w-4" /> Cancel upload
            </button>
          ) : (
            <button type="submit" disabled={busy || files.length === 0} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              {busy ? 'Working…' : `Upload ${files.length || ''} document${files.length === 1 ? '' : 's'}`}
            </button>
          )}
        </form>}

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Upload history</h2>
              <p className="mt-1 text-xs text-slate-400">Your latest 100 batches</p>
            </div>
            <button type="button" onClick={handleRefresh} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50">
              <RefreshCcw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          <div className="mt-4 space-y-2">
            {batches.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-6 text-center text-xs text-slate-500">No upload batches yet.</p>
            ) : batches.map((batch) => {
              const failedJobs = batch.files.flatMap((file) => file.jobs.filter((job) => job.status === 'failed'));
              return (
                <button
                  type="button"
                  key={batch.id}
                  onClick={() => setSelectedBatchId(batch.id)}
                  className={`w-full rounded-lg border px-3 py-3 text-left transition ${selectedBatchId === batch.id ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-slate-950/40 hover:border-slate-700'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-200">{batch.files.map((file) => file.original_name).join(', ')}</p>
                      <p className="mt-1 text-[10px] text-slate-500">{formatDate(batch.created_at)} · {batch.files.length} file{batch.files.length === 1 ? '' : 's'}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold ${statusTone(batch.status)}`}>{batch.status}</span>
                  </div>
                  {failedJobs.length > 0 && (
                    <span className="mt-2 inline-flex items-center gap-1 text-[10px] text-rose-300"><AlertCircle className="h-3 w-3" /> {failedJobs.length} failed job{failedJobs.length === 1 ? '' : 's'}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Batch details</h2>
              <p className="mt-1 text-xs text-slate-400">{selectedBatch ? `ID ${selectedBatch.id}` : 'Select a batch'}</p>
            </div>
            {canRetry && selectedBatch && selectedBatch.files.some((file) =>
              file.jobs.some((job) => job.status === 'failed')
            ) && (
              <button type="button" onClick={() => handleRetry(selectedBatch.id)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50">
                <RotateCcw className="h-3.5 w-3.5" /> Retry failed
              </button>
            )}
          </div>

          {selectedBatch ? (
            <div className="mt-4 space-y-2">
              {selectedBatch.files.map((file) => {
                const job = file.jobs[0];
                return (
                  <div key={file.id} className={`rounded-lg border px-3 py-3 ${selectedFileId === file.id ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-slate-950/40'}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedFileId(file.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start gap-3">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-200">{file.original_name}</p>
                          <p className="mt-1 text-[10px] text-slate-500">{formatBytes(file.size_bytes)} · {file.media_type}</p>
                          {job?.error_message && <p className="mt-2 line-clamp-2 text-[10px] text-rose-300">{job.error_message}</p>}
                        </div>
                        <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] ${statusTone(job?.status || file.status)}`}>{job?.status || file.status}</span>
                      </div>
                    </button>
                    {canManageFiles && (
                      <div className="mt-3 flex justify-end gap-2">
                        {job && ['queued', 'processing'].includes(job.status) && (
                          <button type="button" disabled={busy} onClick={() => handleCancelExtraction(file)} className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50">
                            <Ban className="h-3 w-3" /> Cancel processing
                          </button>
                        )}
                        <button type="button" disabled={busy} onClick={() => setFileToDelete(file)} className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50">
                          <Trash2 className="h-3 w-3" /> Delete file
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">No batch selected.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Extracted content</h2>
              <p className="mt-1 text-xs text-slate-400">{selectedFile ? selectedFile.original_name : 'Select a file'}</p>
            </div>
            {selectedFile && (
              <button type="button" onClick={() => handleDownload(selectedFile)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            )}
          </div>

          {selectedFileIsPdf && (
            <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">iLovePDF processing</h3>
                  <p className="mt-1 text-[10px] leading-4 text-slate-400">
                    Sends this PDF to iLoveAPI. Standard OCR is 5 credits/page; summaries cost 30 credits/page and are not in the free plan.
                  </p>
                </div>
                {canManageFiles && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || !providerCapabilities?.ocr_enabled}
                      onClick={() => handleProviderRequest('ocr')}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Run standard OCR
                    </button>
                    <button
                      type="button"
                      disabled={busy || !providerCapabilities?.summarize_enabled}
                      onClick={() => handleProviderRequest('summarize')}
                      title={providerCapabilities?.summarize_enabled
                        ? 'Run the paid iLovePDF AI Summarizer'
                        : 'Disabled until paid AI credits are available and enabled by the server'}
                      className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Summarize (paid)
                    </button>
                  </div>
                )}
              </div>
              {!providerCapabilities?.ocr_enabled && (
                <p className="mt-2 text-[10px] text-slate-500">
                  OCR is off. Set `GEOINTEL_ILOVEPDF_OCR_ENABLED=true` in the server `.env` and restart the API/worker to enable it.
                </p>
              )}
              {!providerCapabilities?.summarize_enabled && (
                <p className="mt-1 text-[10px] text-slate-500">
                  AI Summarize stays disabled until you have paid AI credits and set `GEOINTEL_ILOVEPDF_AI_ENABLED=true`.
                </p>
              )}
            </div>
          )}

          {providerJobs.length > 0 && (
            <div className="mt-3 space-y-2">
              {providerJobs.map((job) => (
                <article key={job.id} className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                        iLovePDF {job.operation === 'ocr' ? 'OCR' : 'AI summary'}
                      </span>
                      <span className={`rounded-full border px-2 py-1 text-[10px] ${statusTone(job.status)}`}>
                        {job.status}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      {job.page_count} page(s) · estimated {job.estimated_credits} credits
                      {job.remaining_credits_at_start !== null &&
                        ` · ${job.remaining_credits_at_start} available at start`}
                    </span>
                  </div>
                  {job.error_message && <p role="alert" className="mt-2 text-[10px] text-rose-300">{job.error_message}</p>}
                  {job.cleanup_warning && <p className="mt-2 text-[10px] text-amber-200">{job.cleanup_warning}</p>}
                  {job.output_filename && (
                    <button
                      type="button"
                      onClick={() => handleProviderDownload(job)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                    >
                      <Download className="h-3 w-3" /> Download {job.output_filename}
                    </button>
                  )}
                  {job.operation === 'summarize' && job.result_text && (
                    <div className="mt-3 rounded border border-slate-800 bg-slate-900 p-3">
                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Draft narrative · verify before publication
                      </p>
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-5 text-slate-200">
                        {job.result_text}
                      </pre>
                    </div>
                  )}
                  {job.operation === 'ocr' && Array.isArray(job.result_json?.pages) && (
                    <div className="mt-3 space-y-2">
                      {visibleOcrPages.filter((page) => page.job_id === job.id).length === 0 ? (
                        <p className="text-[10px] text-slate-500">
                          No OCR evidence matches the current filters.
                        </p>
                      ) : visibleOcrPages.filter((page) => page.job_id === job.id).map((page) => (
                        <div key={`${job.id}-${page.page_number}`} className="rounded border border-slate-800 bg-slate-900 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Source page {page.page_number} · OCR evidence
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-200">
                            {page.text || 'No selectable text was returned for this page.'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              type="search"
              value={contentSearch}
              onChange={(event) => setContentSearch(event.target.value)}
              placeholder="Filter by district, indicator, or source text"
              aria-label="Filter extracted source evidence"
              className="min-w-[220px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600"
            />
            <select
              value={contentTypeFilter}
              onChange={(event) => setContentTypeFilter(event.target.value)}
              aria-label="Filter extracted content type"
              className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300"
            >
              <option value="all">All content types</option>
              {[...new Set([
                ...extractedContent.map((segment) => segment.content_type),
                ...(providerJobs.some((job) => job.operation === 'ocr') ? ['ocr_page'] : [])
              ])].map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportEvidence}
              disabled={!selectedFile || (!visibleExtractedContent.length && !visibleOcrPages.length)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> Export evidence JSON
            </button>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Filterable source evidence includes page, content type, and extracted text. OCR and AI results are drafts; verify claims and sources before publishing district data.
          </p>

          <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
            {selectedFile?.jobs?.every((job) => job.status === 'queued' || job.status === 'processing') ? (
              <div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-5 text-center text-xs text-amber-200">
                <LoaderCircle className="mx-auto h-5 w-5 animate-spin" />
                <p className="mt-2">Extraction is processing…</p>
              </div>
            ) : extractedContent.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-5 text-center text-xs text-slate-500">
                No extracted content is available for this file yet.
              </p>
            ) : visibleExtractedContent.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-5 text-center text-xs text-slate-500">
                No source evidence matches these filters.
              </p>
            ) : visibleExtractedContent.map((segment) => (
              <article key={segment.id} className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">{segment.content_type}</span>
                  <span className="text-[10px] text-slate-500">
                    {[segment.page_number ? `Page ${segment.page_number}` : null, segment.sheet_name ? `Sheet ${segment.sheet_name}` : null, segment.cell_coordinate].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-200">{segment.content_text}</p>
              </article>
            ))}
          </div>
        </div>
      </div>

      {fileToDelete && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/80 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-upload-title"
            aria-describedby="delete-upload-description"
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
          >
            <h2 id="delete-upload-title" className="text-sm font-semibold text-white">
              Permanently delete file?
            </h2>
            <p id="delete-upload-description" className="mt-2 text-xs leading-5 text-slate-300">
              This deletes {fileToDelete.original_name}, its extracted content, and linked source evidence or candidate claims.
              Files supporting district citations or published evidence remain protected until their provenance is removed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setFileToDelete(null)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50">
                Keep file
              </button>
              <button type="button" disabled={busy} onClick={handleDeleteFile} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50">
                {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete permanently
              </button>
            </div>
          </section>
        </div>
      )}

      {(error || notice) && (
        <div className="xl:col-span-2">
          {error && <p role="alert" className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"><AlertCircle className="h-4 w-4" /> {error}</p>}
          {notice && <p role="status" className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4" /> {notice}</p>}
        </div>
      )}
    </section>
  );
}
