import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { RenderScheduler } from '../../engine/scheduling/RenderScheduler';
import type { SchedulerSnapshot } from '../../engine/scheduling/RenderScheduler';
import { PdfPage } from './PdfPage';
import type { PageRenderMetric } from './PdfPage';

interface PdfViewerProps {
  pdf: PDFDocumentProxy;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onSchedulerMetrics: (metrics: SchedulerSnapshot) => void;
  onError: (error: Error) => void;
}

export function PdfViewer({ pdf, onMetrics, onSchedulerMetrics, onError }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pageRatio, setPageRatio] = useState(0.773);
  const [viewportWidth, setViewportWidth] = useState(0);
  const previousScrollOffsetRef = useRef(0);
  const scrollDirectionRef = useRef(1);
  const [scheduler, setScheduler] = useState<RenderScheduler | null>(null);

  useEffect(() => {
    const instance = new RenderScheduler(3, onSchedulerMetrics, onError);

    setScheduler(instance);

    return () => instance.dispose();
  }, [onError, onSchedulerMetrics]);

  useEffect(() => {
    let active = true;

    const loadFirstPage = async () => {
      const page = await pdf.getPage(1);

      try {
        const viewport = page.getViewport({ scale: 1 });

        if (active) {
          setPageRatio(viewport.width / viewport.height);
        }
      } finally {
        page.cleanup();
      }
    };

    loadFirstPage().catch((error: unknown) => {
      if (active) {
        onError(error instanceof Error ? error : new Error('Unable to inspect the first page.'));
      }
    });

    return () => {
      active = false;
    };
  }, [onError, pdf]);

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setViewportWidth(entry.contentRect.width);
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const element = scrollRef.current;

      if (
        !element ||
        document.activeElement !== element ||
        (event.key !== 'Home' && event.key !== 'End')
      ) {
        return;
      }

      event.preventDefault();
      element.scrollTo({
        top: event.key === 'Home' ? 0 : element.scrollHeight - element.clientHeight,
        behavior: 'auto',
      });
    };

    // Capture at the document level so browser-specific focus/event retargeting
    // cannot bypass the scroll region's Home/End handling.
    document.addEventListener('keydown', handleKeyDown, true);

    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const estimateSize = useCallback(() => {
    const pageWidth = Math.min(Math.max(viewportWidth - 48, 320), 960);

    return pageWidth / pageRatio + 28;
  }, [pageRatio, viewportWidth]);

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: pdf.numPages,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    overscan: 3,
    gap: 24,
    getItemKey: (index) => index + 1,
    onChange: (instance) => {
      const nextOffset = instance.scrollOffset ?? 0;

      if (nextOffset !== previousScrollOffsetRef.current) {
        scrollDirectionRef.current = nextOffset > previousScrollOffsetRef.current ? 1 : -1;
        previousScrollOffsetRef.current = nextOffset;
      }
    },
  });

  const virtualItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const scrollOffset = virtualizer.scrollOffset ?? 0;
  const viewportHeight = scrollRef.current?.clientHeight ?? 0;
  // Announce the page occupying the viewport's visual center, not merely the
  // first partially visible page. This remains stable across browser scroll models.
  const readingOffset = scrollOffset + viewportHeight / 2;
  const currentItem =
    virtualItems.find((item) => item.start <= readingOffset && item.end > readingOffset) ??
    // The viewport center can land in the gap between two pages. In that case,
    // announce the next page rather than incorrectly falling back to page one.
    virtualItems.find((item) => item.end > readingOffset) ??
    virtualItems.at(-1);
  const currentPage = currentItem ? currentItem.index + 1 : 1;

  const scrollportProps = {
    id: 'pdf-pages',
    role: 'region' as const,
    'aria-label': 'Document pages',
    'aria-keyshortcuts': 'PageDown PageUp Home End',
    // The scroll region is intentionally keyboard-focusable for PageUp/PageDown.
    tabIndex: 0,
  };

  return (
    <div className="viewer-scrollport" {...scrollportProps} ref={scrollRef}>
      {scheduler ? (
        <>
          <span className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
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
                  pageNumber={virtualItem.index + 1}
                  priority={
                    virtualItem.start < scrollOffset + viewportHeight &&
                    virtualItem.end > scrollOffset
                      ? 0
                      : Math.abs(virtualItem.start - scrollOffset) +
                        ((scrollDirectionRef.current > 0 && virtualItem.start < scrollOffset) ||
                        (scrollDirectionRef.current < 0 && virtualItem.start > scrollOffset)
                          ? viewportHeight * 2
                          : 0)
                  }
                  placeholderRatio={pageRatio}
                  scheduler={scheduler}
                  onMetrics={onMetrics}
                  onError={onError}
                />
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
