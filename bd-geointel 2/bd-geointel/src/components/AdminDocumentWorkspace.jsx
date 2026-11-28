import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  LoaderCircle,
  RefreshCcw,
  RotateCcw,
  UploadCloud,
  X
} from 'lucide-react';
import {
  createUploadBatch,
  downloadUploadedFile,
  getExtractedContent,
  getUploadBatch,
  listUploadBatches,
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
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef(null);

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

  const refresh = async (token = accessToken) => {
    if (!token) return;
    const nextBatches = await listUploadBatches(token);
    setBatches(nextBatches);
  };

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
    if (!selectedBatchId && batches[0]) setSelectedBatchId(batches[0].id);
  }, [batches, selectedBatchId]);

  useEffect(() => {
    if (!selectedBatch) return;
    if (!selectedFileId || !selectedBatch.files.some((file) => file.id === selectedFileId)) {
      setSelectedFileId(selectedBatch.files[0]?.id || '');
    }
  }, [selectedBatch, selectedFileId]);

  useEffect(() => {
    if (!accessToken || !selectedFileId) {
      setExtractedContent([]);
      return undefined;
    }
    let active = true;
    const loadContent = async () => {
      setExtractedContent([]);
      try {
        const content = await getExtractedContent(accessToken, selectedFileId);
        if (active) setExtractedContent(content);
      } catch (contentError) {
        if (active) setError(contentError.message);
      }
    };
    const job = selectedFile?.jobs?.find((candidate) => candidate.status === 'completed');
    if (job) loadContent();
    return () => { active = false; };
  }, [accessToken, selectedFileId, selectedFile]);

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
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await createUploadBatch(accessToken, files);
      setFiles([]);
      setSelectedBatchId(created.id);
      setSelectedFileId(created.files[0]?.id || '');
      setNotice(`Upload batch created with ${created.files.length} file${created.files.length === 1 ? '' : 's'}.`);
      await refresh(accessToken);
    } catch (uploadError) {
      setError(uploadError.message);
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
              <p className="mt-1 text-xs text-slate-400">PDF, DOCX, XLSX or CSV · 1–10 files · 25 MiB each</p>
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
              addFiles(Array.from(event.dataTransfer.files || []));
            }}
            className={`mt-4 grid min-h-44 place-items-center rounded-xl border border-dashed p-6 text-center transition ${dragging ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-700 bg-slate-950/40 hover:border-slate-600'}`}
          >
            <input ref={fileInputRef} type="file" accept={ACCEPTED_FILES} multiple className="hidden" onChange={(event) => addFiles(Array.from(event.target.files || []))} />
            <div>
              <UploadCloud className="mx-auto h-7 w-7 text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">Drop documents here</p>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800">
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
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-white">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <button type="submit" disabled={busy || files.length === 0} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
            {busy ? 'Uploading…' : `Upload ${files.length || ''} document${files.length === 1 ? '' : 's'}`}
          </button>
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
                  <button
                    type="button"
                    key={file.id}
                    onClick={() => setSelectedFileId(file.id)}
                    className={`w-full rounded-lg border px-3 py-3 text-left ${selectedFileId === file.id ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-slate-950/40'}`}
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
            ) : extractedContent.map((segment) => (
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

      {(error || notice) && (
        <div className="xl:col-span-2">
          {error && <p role="alert" className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"><AlertCircle className="h-4 w-4" /> {error}</p>}
          {notice && <p role="status" className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4" /> {notice}</p>}
        </div>
      )}
    </section>
  );
}
