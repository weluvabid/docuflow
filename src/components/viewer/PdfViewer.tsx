import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfPage } from './PdfPage';
import type { PageRenderMetric } from './PdfPage';

interface PdfViewerProps {
  pdf: PDFDocumentProxy;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onError: (error: Error) => void;
}

export function PdfViewer({ pdf, onMetrics, onError }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pageRatio, setPageRatio] = useState(0.773);
  const [viewportWidth, setViewportWidth] = useState(0);

  useEffect(() => {
    let active = true;

    const loadFirstPage = async () => {
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 1 });

      if (active) {
        setPageRatio(viewport.width / viewport.height);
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
  });

  const virtualItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();

  return (
    <div className="viewer-scrollport" ref={scrollRef}>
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
              placeholderRatio={pageRatio}
              onMetrics={onMetrics}
              onError={onError}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
