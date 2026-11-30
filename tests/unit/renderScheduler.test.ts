import { describe, expect, it, vi } from 'vitest';
import { RenderScheduler } from '../../src/engine/scheduling/RenderScheduler';

function deferred() {
  let resolvePromise: (() => void) | undefined;
  const promise = new Promise<void>((done) => {
    resolvePromise = done;
  });

  return {
    promise,
    resolve: () => resolvePromise?.(),
  };
}

async function flush() {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe('RenderScheduler', () => {
  it('runs no more than the configured concurrency', async () => {
    const first = deferred();
    const second = deferred();
    const started: number[] = [];
    const scheduler = new RenderScheduler(2, () => undefined, vi.fn());

    scheduler.schedule(1, 0, async () => {
      started.push(1);
      await first.promise;
    });
    scheduler.schedule(2, 0, async () => {
      started.push(2);
      await second.promise;
    });
    scheduler.schedule(3, 0, async () => {
      started.push(3);
    });

    await flush();
    expect(started).toEqual([1, 2]);

    first.resolve();
    second.resolve();
    await flush();
    await flush();

    expect(started).toEqual([1, 2, 3]);
    scheduler.dispose();
  });

  it('selects the highest-priority queued task first', async () => {
    const blocker = deferred();
    const started: number[] = [];
    const scheduler = new RenderScheduler(1, () => undefined, vi.fn());

    scheduler.schedule(1, 0, async () => blocker.promise);
    scheduler.schedule(2, 100, async () => {
      started.push(2);
    });
    scheduler.schedule(3, 10, async () => {
      started.push(3);
    });

    blocker.resolve();
    await flush();
    await flush();

    expect(started).toEqual([3, 2]);
    scheduler.dispose();
  });

  it('reorders queued work when its priority changes', async () => {
    const blocker = deferred();
    const started: number[] = [];
    const scheduler = new RenderScheduler(1, () => undefined, vi.fn());

    scheduler.schedule(1, 0, async () => blocker.promise);
    scheduler.schedule(2, 10, async () => {
      started.push(2);
    });
    const third = scheduler.schedule(3, 20, async () => {
      started.push(3);
    });

    third.updatePriority(1);
    blocker.resolve();
    await flush();
    await flush();

    expect(started).toEqual([3, 2]);
    scheduler.dispose();
  });

  it('does not run queued work after cancellation', async () => {
    const blocker = deferred();
    const runQueued = vi.fn(async () => undefined);
    const scheduler = new RenderScheduler(1, () => undefined, vi.fn());

    scheduler.schedule(1, 0, async () => blocker.promise);
    const queued = scheduler.schedule(2, 1, runQueued);

    queued.cancel();
    blocker.resolve();

    await flush();
    await flush();

    expect(runQueued).not.toHaveBeenCalled();
    scheduler.dispose();
  });

  it('does not start a replacement task for a key until its active task settles', async () => {
    const first = deferred();
    const started: string[] = [];
    const scheduler = new RenderScheduler(2, () => undefined, vi.fn());

    const active = scheduler.schedule(7, 0, async (signal) => {
      started.push('old');
      signal.addEventListener('abort', () => first.resolve(), { once: true });
      await first.promise;
    });

    await flush();
    active.cancel();
    scheduler.schedule(7, 0, async () => {
      started.push('new');
    });

    await flush();
    await flush();

    expect(started).toEqual(['old', 'new']);
    scheduler.dispose();
  });

  it('reports queued and active counts', async () => {
    const blocker = deferred();
    const snapshots: Array<{ active: number; queued: number }> = [];
    const scheduler = new RenderScheduler(1, (snapshot) => snapshots.push(snapshot), vi.fn());

    scheduler.schedule(1, 0, async () => blocker.promise);
    scheduler.schedule(2, 1, async () => undefined);

    await flush();

    expect(snapshots.at(-1)).toEqual({ active: 1, queued: 1 });

    blocker.resolve();
    await flush();
    await flush();
    scheduler.dispose();
  });

  it('aborts active work and discards queued work on disposal', async () => {
    const activeStarted = deferred();
    const activeAborted = deferred();
    const queuedRunner = vi.fn(async () => undefined);
    const snapshots: Array<{ active: number; queued: number }> = [];
    const scheduler = new RenderScheduler(1, (snapshot) => snapshots.push(snapshot), vi.fn());

    scheduler.schedule(1, 0, async (signal) => {
      activeStarted.resolve();
      await new Promise<void>((resolve) => {
        if (signal.aborted) {
          resolve();

          return;
        }

        signal.addEventListener('abort', () => resolve(), { once: true });
      });
      activeAborted.resolve();
    });
    scheduler.schedule(2, 1, queuedRunner);

    await activeStarted.promise;
    scheduler.dispose();
    await activeAborted.promise;
    await flush();

    expect(queuedRunner).not.toHaveBeenCalled();
    expect(snapshots.at(-1)).toEqual({ active: 0, queued: 0 });
  });

  it('rejects scheduling after disposal', () => {
    const scheduler = new RenderScheduler(1, () => undefined, vi.fn());

    scheduler.dispose();

    expect(() => scheduler.schedule(1, 0, async () => undefined)).toThrow(
      'Cannot schedule work on a disposed renderer.',
    );
  });

  it('reports task failures and continues pumping queued work', async () => {
    const onError = vi.fn();
    const started: number[] = [];
    const scheduler = new RenderScheduler(1, () => undefined, onError);

    scheduler.schedule(1, 0, async () => {
      throw new Error('render failed');
    });
    scheduler.schedule(2, 1, async () => {
      started.push(2);
    });

    await flush();
    await flush();

    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(new Error('render failed'));
    expect(started).toEqual([2]);
    scheduler.dispose();
  });

  it('does not report failures from cancelled work', async () => {
    const onError = vi.fn();
    const started = deferred();
    const scheduler = new RenderScheduler(1, () => undefined, onError);

    const task = scheduler.schedule(1, 0, async (signal) => {
      started.resolve();
      await new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
      throw new Error('expected cancellation');
    });

    await started.promise;
    task.cancel();
    await flush();

    expect(onError).not.toHaveBeenCalled();
    scheduler.dispose();
  });
});
