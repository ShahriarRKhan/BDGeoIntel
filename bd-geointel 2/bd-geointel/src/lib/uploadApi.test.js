import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createUploadBatch,
  cancelFileExtraction,
  deleteUploadedFile,
  getExtractedContent,
  getProviderCapabilities,
  getProviderJobs,
  getUploadBatch,
  listUploadBatches,
  requestProviderOcr,
  requestProviderSummary,
  retryUploadBatch
} from './uploadApi';

describe('upload API client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('posts multipart files with bearer authorization', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 'batch-1', status: 'uploaded', files: [] })
    });
    vi.stubGlobal('fetch', fetch);

    const file = new File(['district,value\nDhaka,42\n'], 'districts.csv', {
      type: 'text/csv'
    });
    await createUploadBatch('test-token', [file]);

    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain('/uploads/batches');
    expect(options.method).toBe('POST');
    expect(options.headers.get('Authorization')).toBe('Bearer test-token');
    expect(options.body).toBeInstanceOf(FormData);
  });

  it('passes an abort signal to multipart uploads', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 'batch-1', status: 'uploaded', files: [] })
    });
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();

    await createUploadBatch(
      'test-token',
      [new File(['content'], 'report.csv', { type: 'text/csv' })],
      { signal: controller.signal }
    );

    expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('uses authorized batch, content, and retry routes', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => []
    });
    vi.stubGlobal('fetch', fetch);

    await listUploadBatches('token');
    await getUploadBatch('token', 'batch-1');
    await getExtractedContent('token', 'file-1');
    await retryUploadBatch('token', 'batch-1');

    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      [expect.stringContaining('/uploads/batches'), undefined],
      [expect.stringContaining('/uploads/batches/batch-1'), undefined],
      [expect.stringContaining('/uploads/files/file-1/content'), undefined],
      [expect.stringContaining('/uploads/batches/batch-1/retry'), 'POST']
    ]);
  });

  it('uses file cancellation and deletion routes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'batch-1', files: [] })
      })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);

    await cancelFileExtraction('token', 'file-1');
    await deleteUploadedFile('token', 'file-1');

    expect(fetchMock.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      [expect.stringContaining('/uploads/files/file-1/cancel'), 'POST'],
      [expect.stringContaining('/uploads/files/file-1'), 'DELETE']
    ]);
  });

  it('uses authenticated provider capability, job, OCR, and summarize routes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ocr_enabled: true, summarize_enabled: false })
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ id: 'ocr-job' }) })
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ id: 'summary-job' }) });
    vi.stubGlobal('fetch', fetchMock);

    await getProviderCapabilities('token');
    await getProviderJobs('token', 'file-1');
    await requestProviderOcr('token', 'file-1');
    await requestProviderSummary('token', 'file-1');

    expect(fetchMock.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      [expect.stringContaining('/uploads/provider-capabilities'), undefined],
      [expect.stringContaining('/uploads/files/file-1/provider-jobs'), undefined],
      [expect.stringContaining('/uploads/files/file-1/ilovepdf-ocr'), 'POST'],
      [expect.stringContaining('/uploads/files/file-1/ilovepdf-summarize'), 'POST']
    ]);
    expect(fetchMock.mock.calls.every(([, options]) =>
      options.headers.get('Authorization') === 'Bearer token'
    )).toBe(true);
  });

  it('preserves upload abort errors for the admin cancellation UI', async () => {
    const controller = new AbortController();
    const abortError = new DOMException('Aborted', 'AbortError');
    const fetchMock = vi.fn().mockRejectedValue(abortError);
    vi.stubGlobal('fetch', fetchMock);

    await expect(createUploadBatch(
      'token',
      [new File(['content'], 'report.csv', { type: 'text/csv' })],
      { signal: controller.signal }
    )).rejects.toBe(abortError);
  });

  it('shows backend detail errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ detail: 'One or more files have already been uploaded.' })
    }));

    await expect(createUploadBatch('token', [
      new File(['content'], 'copy.csv', { type: 'text/csv' })
    ])).rejects.toThrow('One or more files have already been uploaded.');
  });
});
