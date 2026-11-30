import { memo, useCallback, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SchedulerSnapshot } from '../../engine/scheduling/RenderScheduler';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useKeyboardScroll } from '../../hooks/useKeyboardScroll';
import { usePdfPageGeometry } from '../../hooks/usePdfPageGeometry';
import { useRenderScheduler } from '../../hooks/useRenderScheduler';
import { estimatePageHeight, getCurrentPage, getPageRenderPriority } from '../../lib/viewer';
import type { PageRenderMetric } from '../../lib/renderMetrics';
import { PdfPage } from './PdfPage';

interface PdfViewerProps {
  pdf: PDFDocumentProxy;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onSchedulerMetrics: (metrics: SchedulerSnapshot) => void;
  onError: (error: Error) => void;
}

function PdfViewerComponent({ pdf, onMetrics, onSchedulerMetrics, onError }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewportWidth = useElementWidth(scrollRef);
  const pageRatio = usePdfPageGeometry(pdf, onError);
  const previousScrollOffsetRef = useRef(0);
  const scrollDirectionRef = useRef<1 | -1>(1);
  const scheduler = useRenderScheduler(onSchedulerMetrics, onError);

  useKeyboardScroll(scrollRef);

  const estimateSize = useCallback(
    () => estimatePageHeight(viewportWidth, pageRatio),
    [pageRatio, viewportWidth],
  );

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
  const currentPage = getCurrentPage(virtualItems, readingOffset, pdf.numPages);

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
              pageNumber={virtualItem.index + 1}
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
  );
}

export const PdfViewer = memo(PdfViewerComponent);
