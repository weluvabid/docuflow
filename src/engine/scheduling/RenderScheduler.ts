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

  private onChange: (snapshot: SchedulerSnapshot) => void;
  private onError: (error: Error) => void;

  constructor(
    private readonly concurrency: number,
    onChange: (snapshot: SchedulerSnapshot) => void,
    onError: (error: Error) => void,
  ) {
    this.onChange = onChange;
    this.onError = onError;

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

  setCallbacks(
    onChange: (snapshot: SchedulerSnapshot) => void,
    onError: (error: Error) => void,
  ): void {
    this.onChange = onChange;
    this.onError = onError;
  }

  activate(): void {
    this.disposed = false;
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
      let next: QueueEntry | undefined;

      for (const entry of this.queue.values()) {
        if (this.active.has(entry.key)) {
          continue;
        }

        if (
          !next ||
          entry.priority < next.priority ||
          (entry.priority === next.priority && entry.sequence < next.sequence)
        ) {
          next = entry;
        }
      }

      const selected = next;

      if (!selected) {
        break;
      }

      this.queue.delete(selected.key);
      selected.state = 'active';
      this.active.set(selected.key, selected);
      this.publish();

      void Promise.resolve()
        .then(() => selected.run(selected.controller.signal))
        .catch((error: unknown) => {
          if (!selected.controller.signal.aborted) {
            this.onError(
              error instanceof Error ? error : new Error('A page rendering task failed.'),
            );
          }
        })
        .finally(() => {
          if (this.active.get(selected.key) === selected) {
            this.active.delete(selected.key);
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
