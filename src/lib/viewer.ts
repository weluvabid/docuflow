export interface VirtualPageRange {
  index: number;
  start: number;
  end: number;
}

export function getCurrentPage(
  items: readonly VirtualPageRange[],
  readingOffset: number,
  pageCount: number,
): number {
  let nextPage: number | undefined;
  let lastPage: number | undefined;

  for (const item of items) {
    const page = item.index + 1;

    lastPage = page;

    if (item.start <= readingOffset && item.end > readingOffset) {
      return page;
    }

    if (nextPage === undefined && item.end > readingOffset) {
      nextPage = page;
    }
  }

  return Math.min(pageCount, nextPage ?? lastPage ?? 1);
}

export function getPageRenderPriority(
  pageStart: number,
  pageEnd: number,
  scrollOffset: number,
  viewportHeight: number,
  scrollDirection: 1 | -1,
): number {
  const viewportEnd = scrollOffset + viewportHeight;

  if (pageStart < viewportEnd && pageEnd > scrollOffset) {
    return 0;
  }

  const isBehindViewport =
    scrollDirection > 0 ? pageStart < scrollOffset : pageStart > scrollOffset;

  return Math.abs(pageStart - scrollOffset) + (isBehindViewport ? viewportHeight * 2 : 0);
}

export function estimatePageHeight(viewportWidth: number, pageRatio: number): number {
  const pageWidth = Math.min(Math.max(viewportWidth - 48, 320), 960);

  return pageWidth / pageRatio + 28;
}
