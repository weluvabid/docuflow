import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { RenderScheduler } from '../../engine/scheduling/RenderScheduler';

export interface PageRenderMetric {
  canvasBytes: number;
  renderDurationMs?: number;
}

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  priority: number;
  placeholderRatio: number;
  scheduler: RenderScheduler;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onError: (error: Error) => void;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error('Unable to render this page.');
}

export function PdfPage({
  pdf,
  pageNumber,
  priority,
  placeholderRatio,
  scheduler,
  onMetrics,
  onError,
}: PdfPageProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scheduledTaskRef = useRef<ReturnType<RenderScheduler['schedule']> | null>(null);
  const priorityRef = useRef(priority);
  const renderGenerationRef = useRef<{ active: boolean } | null>(null);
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
    priorityRef.current = priority;
    scheduledTaskRef.current?.updatePriority(priority);
  }, [priority]);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || shellWidth <= 0) {
      return;
    }

    if (renderGenerationRef.current) {
      renderGenerationRef.current.active = false;
    }

    const renderGeneration = { active: true };

    renderGenerationRef.current = renderGeneration;
    let page: PDFPageProxy | undefined;
    let renderTask: RenderTask | undefined;
    let runnerStarted = false;
    let runnerSettled = false;

    onMetrics(pageNumber, { canvasBytes: 0 });

    const scheduledTask = scheduler.schedule(pageNumber, priorityRef.current, async (signal) => {
      runnerStarted = true;
      const startedAt = performance.now();

      try {
        page = await pdf.getPage(pageNumber);

        if (signal.aborted) {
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
        const cancelRender = () => renderTask?.cancel();

        signal.addEventListener('abort', cancelRender, { once: true });

        try {
          await renderTask.promise;
        } finally {
          signal.removeEventListener('abort', cancelRender);
        }

        if (!signal.aborted) {
          canvas.style.opacity = '1';
          onMetrics(pageNumber, {
            canvasBytes: canvasWidth * canvasHeight * 4,
            renderDurationMs: performance.now() - startedAt,
          });
        }
      } catch (error) {
        if (!signal.aborted) {
          onMetrics(pageNumber, { canvasBytes: 0 });
          onError(toError(error));
        }
      } finally {
        // A page proxy owns cached operator-list and graphics resources. Release them
        // after the render task has settled, including cancellation during getPage().
        try {
          page?.cleanup();
        } finally {
          runnerSettled = true;

          if (signal.aborted && renderGeneration.active) {
            // Drop the backing store only when this task still owns the canvas. A newer
            // effect may already be rendering into the same DOM canvas.
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }
    });

    scheduledTaskRef.current = scheduledTask;

    return () => {
      scheduledTask.cancel();
      scheduledTaskRef.current = null;

      // Queued work has no runner cleanup, and completed work has already settled.
      // In-flight work releases its backing store from the runner's finally-block.
      if ((!runnerStarted || runnerSettled) && renderGeneration.active) {
        canvas.width = 0;
        canvas.height = 0;
      }

      onMetrics(pageNumber, null);
    };
  }, [onError, onMetrics, pageNumber, pdf, scheduler, shellWidth]);

  return (
    <div className="pdf-page-shell" ref={shellRef}>
      <div className="page-skeleton" style={{ aspectRatio: `${pageRatio}` }} aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className="pdf-page-canvas"
        role="img"
        aria-label={`Page ${pageNumber}`}
      />
    </div>
  );
}
