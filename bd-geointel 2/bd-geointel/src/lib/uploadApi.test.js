import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createUploadBatch,
  getExtractedContent,
  getUploadBatch,
  listUploadBatches,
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
