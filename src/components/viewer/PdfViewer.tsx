import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  FormEvent,
  PointerEvent as ReactPointerEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SchedulerSnapshot } from '../../engine/scheduling/RenderScheduler';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useKeyboardScroll } from '../../hooks/useKeyboardScroll';
import { usePdfPageGeometry } from '../../hooks/usePdfPageGeometry';
import { useRenderScheduler } from '../../hooks/useRenderScheduler';
import {
  estimatePageHeight,
  getCurrentPage,
  getPageRenderPriority,
  getScrollWindowShift,
  getLogicalPageFromRatio,
  getLogicalScrollbarThumb,
} from '../../lib/viewer';
import type { PageRenderMetric } from '../../lib/renderMetrics';
import { PdfPage } from './PdfPage';

const MAX_WINDOW_PAGES = 800;
const PAGE_EDGE_PADDING = 16;

interface PdfViewerProps {
  pdf: PDFDocumentProxy;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onSchedulerMetrics: (metrics: SchedulerSnapshot) => void;
  onError: (error: Error) => void;
}

function PdfViewerComponent({ pdf, onMetrics, onSchedulerMetrics, onError }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageInputRef = useRef<HTMLInputElement>(null);
  const viewportWidth = useElementWidth(scrollRef);
  const pageRatio = usePdfPageGeometry(pdf, onError);
  const [windowStartPage, setWindowStartPage] = useState(0);
  const pendingEdgeRef = useRef<'start' | 'end' | null>(null);
  const pendingLogicalPageRef = useRef<number | null>(null);
  const scrollbarDraggingRef = useRef(false);
  const rebasingRef = useRef(false);
  const rebaseFrameRef = useRef<number | null>(null);
  const scrollingRef = useRef(false);
  const scrollIdleTimerRef = useRef<number | null>(null);
  const logicalScrollBaseRef = useRef(0);
  const pendingRebaseRef = useRef<{ shift: number; offset: number } | null>(null);
  const deferredRebaseRef = useRef<{ shift: number; offset: number } | null>(null);
  const scheduleRebaseRef = useRef<((rebase: { shift: number; offset: number }) => void) | null>(
    null,
  );
  const previousScrollOffsetRef = useRef(0);
  const scrollDirectionRef = useRef<1 | -1>(1);
  const scheduler = useRenderScheduler(onSchedulerMetrics, onError);

  const lastPageInWindow = Math.min(pdf.numPages, windowStartPage + MAX_WINDOW_PAGES);
  const windowPageCount = lastPageInWindow - windowStartPage;

  useEffect(
    () => () => {
      if (rebaseFrameRef.current !== null) {
        cancelAnimationFrame(rebaseFrameRef.current);
      }

      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current);
      }
    },
    [],
  );

  const estimateSize = useCallback(
    () => estimatePageHeight(viewportWidth, pageRatio),
    [pageRatio, viewportWidth],
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: windowPageCount,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    overscan: 3,
    gap: 24,
    paddingStart: 16,
    paddingEnd: 16,
    getItemKey: (index) => windowStartPage + index + 1,
    onChange: (instance) => {
      const nextOffset = instance.scrollOffset ?? 0;

      if (nextOffset !== previousScrollOffsetRef.current) {
        scrollDirectionRef.current = nextOffset > previousScrollOffsetRef.current ? 1 : -1;
        previousScrollOffsetRef.current = nextOffset;
      }

      const range = instance.range;
      const scrollElement = scrollRef.current;

      if (!range || !scrollElement || rebasingRef.current) {
        return;
      }

      const shift = range
        ? getScrollWindowShift(
            scrollDirectionRef.current,
            range.startIndex,
            range.endIndex,
            windowStartPage,
            windowPageCount,
            pdf.numPages,
          )
        : 0;

      if (shift !== 0 && rebaseFrameRef.current === null) {
        const shiftOffset = instance.getOffsetForIndex(Math.abs(shift), 'start')?.[0];

        if (shiftOffset !== undefined) {
          const rebase = { shift, offset: shiftOffset };

          // Changing scrollTop during a native touch fling can interrupt the
          // browser's momentum and produce a visible jump. Keep only the latest
          // required translation and apply it once native scrolling has settled.
          if (scrollingRef.current) {
            deferredRebaseRef.current = rebase;
          } else {
            scheduleRebaseRef.current?.(rebase);
          }
        }
      } else if (shift === 0) {
        deferredRebaseRef.current = null;
      }
    },
  });

  const scheduleRebase = useCallback((rebase: { shift: number; offset: number }) => {
    if (rebasingRef.current || rebaseFrameRef.current !== null) {
      return;
    }

    if (scrollingRef.current) {
      deferredRebaseRef.current = rebase;

      return;
    }

    rebasingRef.current = true;
    rebaseFrameRef.current = requestAnimationFrame(() => {
      rebaseFrameRef.current = null;

      // A new gesture may begin between scrollend and this animation frame.
      // If it does, wait for that gesture/fling to finish instead of fighting it.
      if (scrollingRef.current) {
        rebasingRef.current = false;
        deferredRebaseRef.current = rebase;

        return;
      }

      // Keep the document coordinate stable. The physical scrollTop is
      // translated only after React has committed the new window, inside
      // useLayoutEffect, so the browser cannot paint the intermediate state.
      pendingRebaseRef.current = rebase;
      deferredRebaseRef.current = null;
      logicalScrollBaseRef.current += rebase.offset * Math.sign(rebase.shift);
      setWindowStartPage((current) => current + rebase.shift);
    });
  }, []);

  useEffect(() => {
    scheduleRebaseRef.current = scheduleRebase;

    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const supportsScrollEnd = 'onscrollend' in element;

    const finishScrolling = () => {
      scrollingRef.current = false;

      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current);
        scrollIdleTimerRef.current = null;
      }

      const deferredRebase = deferredRebaseRef.current;

      if (deferredRebase !== null) {
        scheduleRebaseRef.current?.(deferredRebase);
      }
    };

    const handleScroll = () => {
      scrollingRef.current = true;

      if (!supportsScrollEnd) {
        if (scrollIdleTimerRef.current !== null) {
          window.clearTimeout(scrollIdleTimerRef.current);
        }

        // Compatibility path for browsers without scrollend. Modern browsers
        // use the native event, which includes the end of momentum scrolling.
        scrollIdleTimerRef.current = window.setTimeout(finishScrolling, 200);
      }
    };

    // Capture runs before the virtualizer's target/bubble scroll listener, so
    // onChange sees the active-scroll state for the same scroll event.
    element.addEventListener('scroll', handleScroll, { capture: true, passive: true });

    if (supportsScrollEnd) {
      element.addEventListener('scrollend', finishScrolling);
    }

    return () => {
      element.removeEventListener('scroll', handleScroll, true);

      if (supportsScrollEnd) {
        element.removeEventListener('scrollend', finishScrolling);
      }

      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current);
        scrollIdleTimerRef.current = null;
      }
    };
  }, [scheduleRebase]);

  const scrollPageToTopWithPadding = useCallback(
    (localIndex: number) => {
      const offset = virtualizer.getOffsetForIndex(localIndex, 'start')?.[0];

      if (offset !== undefined) {
        virtualizer.scrollToOffset(Math.max(0, offset - PAGE_EDGE_PADDING));
      }
    },
    [virtualizer],
  );

  useLayoutEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const pendingRebase = pendingRebaseRef.current;

    if (pendingRebase !== null) {
      const currentOffset = element.scrollTop;

      element.scrollTop =
        pendingRebase.shift > 0
          ? Math.max(0, currentOffset - pendingRebase.offset)
          : currentOffset + pendingRebase.offset;
      pendingRebaseRef.current = null;
      previousScrollOffsetRef.current = element.scrollTop;
    }

    const pendingPage = pendingLogicalPageRef.current;

    if (pendingPage !== null) {
      pendingLogicalPageRef.current = null;
      const localIndex = Math.max(
        0,
        Math.min(windowPageCount - 1, pendingPage - windowStartPage - 1),
      );

      scrollPageToTopWithPadding(localIndex);
      previousScrollOffsetRef.current = element.scrollTop;
    } else {
      const pendingEdge = pendingEdgeRef.current;

      if (pendingEdge) {
        element.scrollTop = pendingEdge === 'start' ? 0 : element.scrollHeight;
        pendingEdgeRef.current = null;
        previousScrollOffsetRef.current = element.scrollTop;
      }
    }

    rebasingRef.current = false;
  }, [scrollPageToTopWithPadding, windowPageCount, windowStartPage]);

  const navigateToPage = useCallback(
    (requestedPage: number) => {
      const targetPage = Math.max(1, Math.min(pdf.numPages, Math.round(requestedPage)));

      if (rebaseFrameRef.current !== null) {
        cancelAnimationFrame(rebaseFrameRef.current);
        rebaseFrameRef.current = null;
      }

      rebasingRef.current = false;
      deferredRebaseRef.current = null;
      const nextStart = Math.max(
        0,
        Math.min(
          targetPage - 1 - Math.floor(MAX_WINDOW_PAGES / 2),
          pdf.numPages - MAX_WINDOW_PAGES,
        ),
      );

      pendingEdgeRef.current = null;

      if (nextStart === windowStartPage) {
        pendingLogicalPageRef.current = null;
        scrollPageToTopWithPadding(targetPage - windowStartPage - 1);

        return;
      }

      pendingLogicalPageRef.current = targetPage;
      pendingEdgeRef.current = null;
      // A direct jump can replace the segment without traversing its prefix.
      // Seed the logical base from the document-wide estimate; subsequent
      // measured rebases then preserve the exact accumulated pixel coordinate.
      logicalScrollBaseRef.current = nextStart * (estimateSize() + 24);
      setWindowStartPage(nextStart);
    },
    [estimateSize, pdf.numPages, scrollPageToTopWithPadding, windowStartPage],
  );

  useKeyboardScroll(
    scrollRef,
    () => navigateToPage(1),
    () => navigateToPage(pdf.numPages),
  );

  const handleScrollbarPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      scrollbarDraggingRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

      navigateToPage(getLogicalPageFromRatio(ratio, pdf.numPages));
    },
    [navigateToPage, pdf.numPages],
  );

  const handleScrollbarPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!scrollbarDraggingRef.current) {
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

      navigateToPage(getLogicalPageFromRatio(ratio, pdf.numPages));
    },
    [navigateToPage, pdf.numPages],
  );

  const virtualItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const scrollOffset = virtualizer.scrollOffset ?? 0;
  const viewportHeight = scrollRef.current?.clientHeight ?? 0;
  // Announce the page occupying the viewport's visual center, not merely the
  // first partially visible page. This remains stable across browser scroll models.
  const readingOffset = scrollOffset + viewportHeight / 2;
  const currentPage =
    windowStartPage + getCurrentPage(virtualItems, readingOffset, windowPageCount);

  useEffect(() => {
    if (pageInputRef.current && document.activeElement !== pageInputRef.current) {
      pageInputRef.current.value = String(currentPage);
    }
  }, [currentPage]);

  const handlePageSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const requestedPage = Number(pageInputRef.current?.value);

      if (Number.isInteger(requestedPage)) {
        const targetPage = Math.max(1, Math.min(pdf.numPages, requestedPage));

        navigateToPage(targetPage);

        if (pageInputRef.current) {
          pageInputRef.current.value = String(targetPage);
        }
      } else if (pageInputRef.current) {
        pageInputRef.current.value = String(currentPage);
      }
    },
    [currentPage, navigateToPage, pdf.numPages],
  );

  useEffect(() => {
    const handleViewerShortcuts = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }

      const target = event.target;

      if (
        target instanceof HTMLElement &&
        target.closest(
          'input, textarea, select, button, a, [contenteditable="true"], [role="textbox"]',
        )
      ) {
        return;
      }

      if (window.getSelection()?.toString()) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === 'g') {
        event.preventDefault();
        pageInputRef.current?.focus();
        pageInputRef.current?.select();
      } else if (key === 'n' && currentPage < pdf.numPages) {
        event.preventDefault();
        navigateToPage(currentPage + 1);
      } else if (key === 'p' && currentPage > 1) {
        event.preventDefault();
        navigateToPage(currentPage - 1);
      }
    };

    document.addEventListener('keydown', handleViewerShortcuts);

    return () => document.removeEventListener('keydown', handleViewerShortcuts);
  }, [currentPage, navigateToPage, pdf.numPages]);

  const handleScrollbarKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      let target: number | null = null;

      if (event.key === 'ArrowDown' || event.key === 'PageDown') {
        target = currentPage + (event.key === 'PageDown' ? 10 : 1);
      }

      if (event.key === 'ArrowUp' || event.key === 'PageUp') {
        target = currentPage - (event.key === 'PageUp' ? 10 : 1);
      }

      if (event.key === 'Home') {
        target = 1;
      }

      if (event.key === 'End') {
        target = pdf.numPages;
      }

      if (target !== null) {
        event.preventDefault();
        navigateToPage(target);
      }
    },
    [currentPage, navigateToPage, pdf.numPages],
  );

  // The logical coordinate is independent of the current physical segment.
  // logicalScrollBaseRef accumulates the exact measured distance removed from
  // the top during each rebase; scrollTop is only the segment-local remainder.
  const logicalOffset = logicalScrollBaseRef.current + scrollOffset;
  const logicalPagePitch = estimateSize() + 24;
  const logicalDocumentHeight = Math.max(viewportHeight, pdf.numPages * logicalPagePitch - 24);
  const { height: thumbHeight, top: thumbTop } = getLogicalScrollbarThumb(
    logicalOffset,
    logicalDocumentHeight,
    viewportHeight,
  );

  const scrollportProps = {
    id: 'pdf-pages',
    role: 'region' as const,
    'aria-label': 'Document pages',
    'aria-keyshortcuts': 'PageDown PageUp Home End N P G',
    // The scroll region is intentionally keyboard-focusable for PageUp/PageDown.
    tabIndex: 0,
  };

  return (
    <div className="relative size-full min-h-0">
      <nav
        className="absolute left-1/2 top-3 z-[15] flex -translate-x-1/2 items-center gap-[5px] rounded-[9px] border border-stone-300/85 bg-stone-50/95 p-[5px] text-stone-700 shadow-[0_2px_8px_rgb(0_0_0_/_7%)] backdrop-blur-[8px] max-[640px]:top-2 max-[640px]:gap-0.5 max-[640px]:p-[3px]"
        aria-label="Page navigation"
      >
        <button
          type="button"
          className="grid size-7 cursor-pointer place-items-center rounded-md text-inherit hover:bg-stone-200 disabled:cursor-default disabled:opacity-30 max-[640px]:size-[26px]"
          aria-label="Previous page"
          title="Previous page"
          disabled={currentPage <= 1}
          onClick={() => navigateToPage(currentPage - 1)}
        >
          <svg
            className="size-4 fill-none stroke-current [stroke-width:1.6] [stroke-linecap:round] [stroke-linejoin:round]"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="m12.5 4.5-5 5.5 5 5.5" />
          </svg>
        </button>
        <form
          className="flex items-center gap-[5px] text-[11px] tabular-nums text-stone-500"
          onSubmit={handlePageSubmit}
        >
          <label className="sr-only" htmlFor="pdf-page-number">
            Go to page
          </label>
          <input
            ref={pageInputRef}
            id="pdf-page-number"
            className="h-7 w-12 appearance-none rounded-[5px] border border-transparent bg-transparent text-center text-xs text-stone-800 outline-none focus-visible:border-stone-400 focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-stone-500 focus-visible:outline-offset-1 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            type="number"
            inputMode="numeric"
            min={1}
            max={pdf.numPages}
            defaultValue={currentPage}
            onBlur={() => {
              const value = Number(pageInputRef.current?.value);

              if (!Number.isInteger(value) || value < 1 || value > pdf.numPages) {
                if (pageInputRef.current) {
                  pageInputRef.current.value = String(currentPage);
                }
              }
            }}
          />
          <span aria-hidden="true">/ {pdf.numPages.toLocaleString()}</span>
          <button className="sr-only" type="submit">
            Go to page
          </button>
        </form>
        <button
          type="button"
          className="grid size-7 cursor-pointer place-items-center rounded-md text-inherit hover:bg-stone-200 disabled:cursor-default disabled:opacity-30 max-[640px]:size-[26px]"
          aria-label="Next page"
          title="Next page"
          disabled={currentPage >= pdf.numPages}
          onClick={() => navigateToPage(currentPage + 1)}
        >
          <svg
            className="size-4 fill-none stroke-current [stroke-width:1.6] [stroke-linecap:round] [stroke-linejoin:round]"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="m7.5 4.5 5 5.5-5 5.5" />
          </svg>
        </button>
      </nav>
      <div className="viewer-scrollport" {...scrollportProps} ref={scrollRef}>
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          Page {currentPage} of {pdf.numPages}
        </span>
        <div className="relative w-full" style={{ height: `${totalSize}px` }}>
          {virtualItems.map((virtualItem) => (
            <div
              key={virtualItem.key}
              className="absolute left-0 top-0 w-full"
              data-index={virtualItem.index}
              ref={virtualizer.measureElement}
              style={{
                transform: `translateY(${virtualItem.start}px)`,
              }}
            >
              <PdfPage
                pdf={pdf}
                pageNumber={windowStartPage + virtualItem.index + 1}
                priority={getPageRenderPriority(
                  virtualItem.start,
                  virtualItem.end,
                  scrollOffset,
                  viewportHeight,
                  scrollDirectionRef.current,
                )}
                placeholderRatio={pageRatio}
                scheduler={scheduler}
                onMetrics={onMetrics}
                onError={onError}
              />
            </div>
          ))}
        </div>
      </div>
      {pdf.numPages > 1 && (
        <div
          className="logical-scrollbar group absolute right-[7px] top-3 bottom-3 z-20 w-3.5 touch-none cursor-pointer select-none rounded-full opacity-[0.42] transition-opacity duration-[120ms] hover:opacity-100 focus-visible:opacity-100"
          role="scrollbar"
          aria-label="Document position"
          aria-controls="pdf-pages"
          aria-orientation="vertical"
          aria-valuemin={1}
          aria-valuemax={pdf.numPages}
          aria-valuenow={currentPage}
          aria-valuetext={`Page ${currentPage} of ${pdf.numPages}`}
          tabIndex={0}
          onPointerDown={handleScrollbarPointerDown}
          onPointerMove={handleScrollbarPointerMove}
          onPointerUp={() => {
            scrollbarDraggingRef.current = false;
          }}
          onPointerCancel={() => {
            scrollbarDraggingRef.current = false;
          }}
          onLostPointerCapture={() => {
            scrollbarDraggingRef.current = false;
          }}
          onKeyDown={handleScrollbarKeyDown}
        >
          <span
            className="logical-scrollbar-thumb absolute right-1 w-1.5 min-h-3 rounded-full bg-[#777773] transition-[width,background-color] duration-100 group-hover:right-0.75 group-hover:w-2 group-hover:bg-[#42423f]"
            style={{ height: `${thumbHeight}%`, top: `${thumbTop}%` }}
          />
        </div>
      )}
    </div>
  );
}

export const PdfViewer = memo(PdfViewerComponent);
