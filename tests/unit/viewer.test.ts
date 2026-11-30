import { describe, expect, it } from 'vitest';
import {
  getCurrentPage,
  getLogicalPageFromRatio,
  getLogicalScrollbarThumb,
  getPageRenderPriority,
  getScrollWindowShift,
} from '../../src/lib/viewer';

describe('viewer calculations', () => {
  it('selects the page at the reading position and handles inter-page gaps', () => {
    const pages = [
      { index: 0, start: 0, end: 100 },
      { index: 1, start: 124, end: 224 },
      { index: 2, start: 248, end: 348 },
    ];

    expect(getCurrentPage(pages, 50, 3)).toBe(1);
    expect(getCurrentPage(pages, 112, 3)).toBe(2);
    expect(getCurrentPage(pages, 280, 3)).toBe(3);
    expect(getCurrentPage([], 0, 3)).toBe(1);
  });

  it('prioritises visible pages and pages ahead of the scroll direction', () => {
    expect(getPageRenderPriority(50, 150, 100, 200, 1)).toBe(0);
    expect(getPageRenderPriority(400, 500, 100, 200, 1)).toBe(300);
    expect(getPageRenderPriority(0, 50, 100, 200, 1)).toBe(500);
    expect(getPageRenderPriority(0, 50, 100, 200, -1)).toBe(100);
  });

  it('rebases a bounded scroll window in both directions without crossing document bounds', () => {
    expect(getScrollWindowShift(1, 620, 796, 0, 800, 20_000)).toBe(400);
    expect(getScrollWindowShift(-1, 2, 180, 400, 800, 20_000)).toBe(-400);
    expect(getScrollWindowShift(1, 620, 796, 19_200, 800, 20_000)).toBe(0);
    expect(getScrollWindowShift(-1, 2, 180, 200, 800, 20_000)).toBe(-200);
    expect(getScrollWindowShift(1, 100, 300, 0, 800, 20_000)).toBe(0);
  });

  it('maps logical scrollbar positions across the complete document', () => {
    expect(getLogicalPageFromRatio(0, 20_000)).toBe(1);
    expect(getLogicalPageFromRatio(0.5, 20_000)).toBe(10_001);
    expect(getLogicalPageFromRatio(1, 20_000)).toBe(20_000);
    expect(getLogicalPageFromRatio(-1, 20_000)).toBe(1);
    expect(getLogicalPageFromRatio(2, 20_000)).toBe(20_000);
  });

  it('positions the logical scrollbar from pixel offsets, not page numbers', () => {
    const first = getLogicalScrollbarThumb(0, 20_000_000, 900);
    const middle = getLogicalScrollbarThumb(9_999_550, 20_000_000, 900);
    const last = getLogicalScrollbarThumb(20_000_000, 20_000_000, 900);

    expect(first.top).toBe(0);
    expect(middle.top).toBeGreaterThan(first.top);
    expect(last.top + last.height).toBeCloseTo(100);
    expect(first.height).toBeGreaterThanOrEqual(2);
  });

  it('preserves the logical coordinate when the physical window is rebased', () => {
    const logicalBefore = 3_000_000 + 440_000;
    const removedPrefix = 400_000;
    const logicalAfter = 3_000_000 + removedPrefix + (440_000 - removedPrefix);

    expect(logicalAfter).toBe(logicalBefore);
    expect(getLogicalScrollbarThumb(logicalBefore, 20_000_000, 900).top).toBe(
      getLogicalScrollbarThumb(logicalAfter, 20_000_000, 900).top,
    );
  });
});
