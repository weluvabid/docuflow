import { describe, expect, it } from 'vitest';
import { getCurrentPage, getPageRenderPriority } from '../../src/lib/viewer';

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
});
