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

export function getScrollWindowShift(
  direction: 1 | -1,
  rangeStart: number,
  rangeEnd: number,
  windowStartPage: number,
  windowPageCount: number,
  totalPages: number,
): number {
  if (
    direction > 0 &&
    rangeEnd >= windowPageCount - 160 &&
    windowStartPage + windowPageCount < totalPages
  ) {
    return Math.min(400, totalPages - windowStartPage - windowPageCount);
  }

  if (direction < 0 && rangeStart <= 160 && windowStartPage > 0) {
    return -Math.min(400, windowStartPage);
  }

  return 0;
}

export function getLogicalPageFromRatio(ratio: number, totalPages: number): number {
  if (totalPages <= 1) {
    return 1;
  }

  return 1 + Math.round(Math.max(0, Math.min(1, ratio)) * (totalPages - 1));
}

export function getLogicalScrollbarThumb(
  currentPage: number,
  totalPages: number,
  viewportHeight: number,
  estimatedPageHeight: number,
): { height: number; top: number } {
  const documentHeight = Math.max(1, totalPages * estimatedPageHeight);
  const height = Math.max(2, Math.min(100, (100 * Math.max(1, viewportHeight)) / documentHeight));
  const progress =
    (Math.max(1, Math.min(totalPages, currentPage)) - 1) / Math.max(1, totalPages - 1);

  return { height, top: progress * (100 - height) };
}
