import { describe, expect, it } from 'vitest';
import { calculatePercentile, RollingSampleWindow } from '../../src/lib/renderMetrics';

describe('render metrics', () => {
  it('calculates a nearest-rank percentile from sorted samples', () => {
    expect(calculatePercentile([10, 20, 30, 40], 0.95)).toBe(40);
    expect(calculatePercentile([], 0.95)).toBe(0);
    expect(calculatePercentile([10, 20], 2)).toBe(20);
  });

  it('maintains a bounded rolling window and sorted percentile view', () => {
    const samples = new RollingSampleWindow(3);

    samples.push(30);
    samples.push(10);
    samples.push(20);
    expect(samples.percentile(0.95)).toBe(30);

    samples.push(5);
    expect(samples.percentile(0.95)).toBe(20);

    samples.push(Number.NaN);
    samples.push(-1);
    expect(samples.percentile(0.95)).toBe(20);

    samples.reset();
    expect(samples.percentile(0.95)).toBe(0);
  });

  it('rejects invalid capacities', () => {
    expect(() => new RollingSampleWindow(0)).toThrow(RangeError);
    expect(() => new RollingSampleWindow(1.5)).toThrow(RangeError);
  });
});
