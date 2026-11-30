export interface SchedulerSnapshot {
  active: number;
  queued: number;
}

export interface ScheduledTask {
  updatePriority(priority: number): void;
  cancel(): void;
}

type TaskRunner = (signal: AbortSignal) => Promise<void>;

interface QueueEntry {
  key: number;
  priority: number;
  sequence: number;
  run: TaskRunner;
  controller: AbortController;
  state: 'queued' | 'active';
}

export class RenderScheduler {
  private readonly queue = new Map<number, QueueEntry>();
  private readonly active = new Map<number, QueueEntry>();
  private sequence = 0;
  private disposed = false;

  constructor(
    private readonly concurrency: number,
    private readonly onChange: (snapshot: SchedulerSnapshot) => void,
    private readonly onError: (error: Error) => void,
  ) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new RangeError('Render concurrency must be a positive integer.');
    }
  }

  schedule(key: number, priority: number, run: TaskRunner): ScheduledTask {
    if (this.disposed) {
      throw new Error('Cannot schedule work on a disposed renderer.');
    }

    this.cancel(key);

    const entry: QueueEntry = {
      key,
      priority: this.normalizePriority(priority),
      sequence: this.sequence++,
      run,
      controller: new AbortController(),
      state: 'queued',
    };

    this.queue.set(key, entry);
    this.publish();
    this.pump();

    return {
      updatePriority: (nextPriority) => {
        if (entry.state !== 'queued' || this.queue.get(key) !== entry) {
          return;
        }

        entry.priority = this.normalizePriority(nextPriority);
        this.pump();
      },
      cancel: () => this.cancelEntry(entry),
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    for (const entry of this.queue.values()) {
      entry.controller.abort();
    }

    for (const entry of this.active.values()) {
      entry.controller.abort();
    }

    this.queue.clear();
    this.publish();
  }

  private cancel(key: number): void {
    const queued = this.queue.get(key);

    if (queued) {
      this.cancelEntry(queued);
    }

    const active = this.active.get(key);

    if (active) {
      this.cancelEntry(active);
    }
  }

  private cancelEntry(entry: QueueEntry): void {
    if (entry.controller.signal.aborted) {
      return;
    }

    entry.controller.abort();

    if (this.queue.get(entry.key) === entry) {
      this.queue.delete(entry.key);
    }

    this.publish();
    this.pump();
  }

  private pump(): void {
    if (this.disposed) {
      return;
    }

    while (this.active.size < this.concurrency && this.queue.size > 0) {
      const next = [...this.queue.values()]
        .filter((entry) => !this.active.has(entry.key))
        .sort((left, right) => {
          return left.priority - right.priority || left.sequence - right.sequence;
        })[0];

      if (!next) {
        break;
      }

      this.queue.delete(next.key);
      next.state = 'active';
      this.active.set(next.key, next);
      this.publish();

      void Promise.resolve()
        .then(() => next.run(next.controller.signal))
        .catch((error: unknown) => {
          if (!next.controller.signal.aborted) {
            this.onError(
              error instanceof Error ? error : new Error('A page rendering task failed.'),
            );
          }
        })
        .finally(() => {
          if (this.active.get(next.key) === next) {
            this.active.delete(next.key);
          }

          this.publish();
          this.pump();
        });
    }
  }

  private publish(): void {
    this.onChange({ active: this.active.size, queued: this.queue.size });
  }

  private normalizePriority(priority: number): number {
    return Number.isFinite(priority) ? Math.max(0, priority) : Number.MAX_SAFE_INTEGER;
  }
}
