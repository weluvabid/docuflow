export interface PageRenderMetric {
  canvasBytes: number;
  pageAcquireMs?: number;
  renderSetupMs?: number;
  pdfRenderMs?: number;
  schedulerWaitMs?: number;
  renderExecutionMs?: number;
  renderRequestMs?: number;
}

export interface PageMetricsSnapshot {
  renderedPages: number;
  canvasMemoryBytes: number;
  pageAcquireP95Ms: number;
  renderSetupP95Ms: number;
  pdfRenderP95Ms: number;
  schedulerWaitP95Ms: number;
  renderExecutionP95Ms: number;
  renderRequestP95Ms: number;
}

export function calculatePercentile(sortedValues: readonly number[], percentile: number): number {
  if (sortedValues.length === 0) {
    return 0;
  }

  const normalizedPercentile = Math.min(1, Math.max(0, percentile));
  const index = Math.max(0, Math.ceil(sortedValues.length * normalizedPercentile) - 1);

  return sortedValues[index] ?? 0;
}

/** Maintains a bounded rolling sample and its sorted representation. */
export class RollingSampleWindow {
  private readonly samples: number[];
  private readonly sortedSamples: number[] = [];
  private cursor = 0;
  private size = 0;

  constructor(private readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError('Sample window capacity must be a positive integer.');
    }

    this.samples = new Array<number>(capacity);
  }

  push(value: number): void {
    if (!Number.isFinite(value) || value < 0) {
      return;
    }

    if (this.size === this.capacity) {
      const outgoing = this.samples[this.cursor];

      if (outgoing !== undefined) {
        const outgoingIndex = this.lowerBound(outgoing);

        this.sortedSamples.splice(outgoingIndex, 1);
      }
    } else {
      this.size += 1;
    }

    this.samples[this.cursor] = value;
    this.cursor = (this.cursor + 1) % this.capacity;

    const insertionIndex = this.upperBound(value);

    this.sortedSamples.splice(insertionIndex, 0, value);
  }

  percentile(percentile: number): number {
    return calculatePercentile(this.sortedSamples, percentile);
  }

  reset(): void {
    this.samples.fill(0);
    this.sortedSamples.length = 0;
    this.cursor = 0;
    this.size = 0;
  }

  private lowerBound(value: number): number {
    let low = 0;
    let high = this.sortedSamples.length;

    while (low < high) {
      const middle = low + ((high - low) >>> 1);

      if ((this.sortedSamples[middle] ?? 0) < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    return low;
  }

  private upperBound(value: number): number {
    let low = 0;
    let high = this.sortedSamples.length;

    while (low < high) {
      const middle = low + ((high - low) >>> 1);

      if ((this.sortedSamples[middle] ?? 0) <= value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    return low;
  }
}
