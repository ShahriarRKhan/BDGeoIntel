import { describe, expect, it, vi } from 'vitest';
import { createLatestOnlyQueue } from './latestOnlyQueue';

describe('latest-only async queue', () => {
  it('serializes sends and coalesces pending values to the newest one', async () => {
    let releaseFirst;
    const firstSend = new Promise((resolve) => { releaseFirst = resolve; });
    const send = vi.fn()
      .mockImplementationOnce(() => firstSend)
      .mockResolvedValue(undefined);
    const queue = createLatestOnlyQueue(send);

    queue.enqueue('old');
    queue.enqueue('intermediate');
    queue.enqueue('newest');
    await Promise.resolve();
    expect(send.mock.calls).toEqual([['old']]);

    releaseFirst();
    await vi.waitFor(() => expect(send.mock.calls).toEqual([['old'], ['newest']]));
    queue.stop();
  });

  it('drops pending values when stopped and reports send failures', async () => {
    const onError = vi.fn();
    const queue = createLatestOnlyQueue(vi.fn().mockRejectedValue(new Error('offline')), onError);
    queue.enqueue('fix');
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(new Error('offline')));
    queue.enqueue('ignored');
    queue.stop();
  });
});
