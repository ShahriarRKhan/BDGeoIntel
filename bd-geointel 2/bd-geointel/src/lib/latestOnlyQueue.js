export function createLatestOnlyQueue(send, onError = () => {}) {
  let pending;
  let running = false;
  let stopped = false;

  const drain = async () => {
    if (running || stopped) return;
    running = true;
    try {
      while (!stopped && pending !== undefined) {
        const value = pending;
        pending = undefined;
        try {
          await send(value);
        } catch (error) {
          if (!stopped) onError(error);
        }
      }
    } finally {
      running = false;
      if (!stopped && pending !== undefined) void drain();
    }
  };

  return {
    enqueue(value) {
      if (stopped) return;
      pending = value;
      void drain();
    },
    stop() {
      stopped = true;
      pending = undefined;
    }
  };
}
