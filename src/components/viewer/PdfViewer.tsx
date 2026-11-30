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
  const logicalScrollBaseRef = useRef(0);
  const pendingRebaseRef = useRef<{ shift: number; offset: number } | null>(null);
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
          // TanStack Virtual invokes onChange from its measurement/notification
          // cycle. Defer both scroll rebasing and React state updates so we never
          // synchronously re-enter that cycle from inside onChange.
          rebasingRef.current = true;
          rebaseFrameRef.current = requestAnimationFrame(() => {
            rebaseFrameRef.current = null;

            // Keep the document coordinate stable. The physical scrollTop is
            // translated only after React has committed the new window, inside
            // useLayoutEffect, so the browser cannot paint the intermediate state.
            pendingRebaseRef.current = { shift, offset: shiftOffset };
            logicalScrollBaseRef.current += shiftOffset * Math.sign(shift);
            setWindowStartPage((current) => current + shift);
          });
        }
      }
    },
  });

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

      virtualizer.scrollToIndex(localIndex, { align: 'start' });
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
  }, [virtualizer, windowPageCount, windowStartPage]);

  const navigateToPage = useCallback(
    (requestedPage: number) => {
      const targetPage = Math.max(1, Math.min(pdf.numPages, Math.round(requestedPage)));

      if (rebaseFrameRef.current !== null) {
        cancelAnimationFrame(rebaseFrameRef.current);
        rebaseFrameRef.current = null;
      }

      rebasingRef.current = false;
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
        virtualizer.scrollToIndex(targetPage - windowStartPage - 1, { align: 'start' });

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
    [estimateSize, pdf.numPages, virtualizer, windowStartPage],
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
    <div className="viewer-container">
      <nav className="viewer-page-navigation" aria-label="Page navigation">
        <button
          type="button"
          className="viewer-page-navigation-button"
          aria-label="Previous page"
          title="Previous page"
          disabled={currentPage <= 1}
          onClick={() => navigateToPage(currentPage - 1)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m12.5 4.5-5 5.5 5 5.5" />
          </svg>
        </button>
        <form className="viewer-page-navigation-form" onSubmit={handlePageSubmit}>
          <label className="sr-only" htmlFor="pdf-page-number">
            Go to page
          </label>
          <input
            ref={pageInputRef}
            id="pdf-page-number"
            className="viewer-page-navigation-input"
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
          className="viewer-page-navigation-button"
          aria-label="Next page"
          title="Next page"
          disabled={currentPage >= pdf.numPages}
          onClick={() => navigateToPage(currentPage + 1)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m7.5 4.5 5 5.5-5 5.5" />
          </svg>
        </button>
      </nav>
      <div className="viewer-scrollport" {...scrollportProps} ref={scrollRef}>
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          Page {currentPage} of {pdf.numPages}
        </span>
        <div className="virtual-document" style={{ height: `${totalSize}px` }}>
          {virtualItems.map((virtualItem) => (
            <div
              key={virtualItem.key}
              className="virtual-row"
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
          className="logical-scrollbar"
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
            className="logical-scrollbar-thumb"
            style={{ height: `${thumbHeight}%`, top: `${thumbTop}%` }}
          />
        </div>
      )}
    </div>
  );
}

export const PdfViewer = memo(PdfViewerComponent);
