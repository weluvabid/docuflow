import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

export interface PageRenderMetric {
  canvasBytes: number;
  isRendering: boolean;
}

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  placeholderRatio: number;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onError: (error: Error) => void;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error('Unable to render this page.');
}

export function PdfPage({ pdf, pageNumber, placeholderRatio, onMetrics, onError }: PdfPageProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shellWidth, setShellWidth] = useState(0);
  const [pageRatio, setPageRatio] = useState(placeholderRatio);

  useEffect(() => {
    const shell = shellRef.current;

    if (!shell) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setShellWidth(Math.floor(entry.contentRect.width));
      }
    });

    observer.observe(shell);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || shellWidth <= 0) {
      return;
    }

    let cancelled = false;
    let renderFinished = false;
    let renderTask: RenderTask | undefined;
    let page: PDFPageProxy | undefined;

    onMetrics(pageNumber, { canvasBytes: 0, isRendering: true });

    const render = async () => {
      try {
        page = await pdf.getPage(pageNumber);

        if (cancelled) {
          return;
        }

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = shellWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(Math.max(1, window.devicePixelRatio || 1), 2);
        const canvasWidth = Math.ceil(viewport.width * outputScale);
        const canvasHeight = Math.ceil(viewport.height * outputScale);

        setPageRatio(baseViewport.width / baseViewport.height);
        canvas.style.opacity = '0';
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const renderParameters = {
          canvas,
          viewport,
          ...(outputScale !== 1
            ? {
                transform: [outputScale, 0, 0, outputScale, 0, 0] as [
                  number,
                  number,
                  number,
                  number,
                  number,
                  number,
                ],
              }
            : {}),
        };

        renderTask = page.render(renderParameters);
        await renderTask.promise;

        if (!cancelled) {
          canvas.style.opacity = '1';
          onMetrics(pageNumber, {
            canvasBytes: canvasWidth * canvasHeight * 4,
            isRendering: false,
          });
        }
      } catch (error) {
        if (!cancelled) {
          onMetrics(pageNumber, { canvasBytes: 0, isRendering: false });
          onError(toError(error));
        }
      } finally {
        renderFinished = true;

        if (cancelled) {
          page?.cleanup();
        }
      }
    };

    render().catch((error: unknown) => onError(toError(error)));

    return () => {
      cancelled = true;

      if (renderFinished) {
        page?.cleanup();
      } else {
        renderTask?.cancel();
      }

      onMetrics(pageNumber, null);
    };
  }, [onError, onMetrics, pageNumber, pdf, shellWidth]);

  return (
    <div className="pdf-page-shell" ref={shellRef}>
      <div className="page-skeleton" style={{ aspectRatio: `${pageRatio}` }} />
      <canvas
        key={shellWidth}
        ref={canvasRef}
        className="pdf-page-canvas"
        aria-label={`Page ${pageNumber}`}
      />
    </div>
  );
}
