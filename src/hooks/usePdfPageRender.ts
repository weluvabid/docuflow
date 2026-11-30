import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { RenderScheduler } from '../engine/scheduling/RenderScheduler';
import { toError } from '../lib/errors';
import type { PageRenderMetric } from '../lib/renderMetrics';

interface UsePdfPageRenderOptions {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  priority: number;
  placeholderRatio: number;
  shellWidth: number;
  scheduler: RenderScheduler;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  textLayerRef: RefObject<HTMLDivElement | null>;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onError: (error: Error) => void;
}

export function usePdfPageRender({
  pdf,
  pageNumber,
  priority,
  placeholderRatio,
  shellWidth,
  scheduler,
  canvasRef,
  textLayerRef,
  onMetrics,
  onError,
}: UsePdfPageRenderOptions): number {
  const scheduledTaskRef = useRef<ReturnType<RenderScheduler['schedule']> | null>(null);
  const priorityRef = useRef(priority);
  const renderGenerationRef = useRef<{ active: boolean } | null>(null);
  const [pageRatio, setPageRatio] = useState(placeholderRatio);

  useEffect(() => {
    priorityRef.current = priority;
    scheduledTaskRef.current?.updatePriority(priority);
  }, [priority]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const textLayerElement = textLayerRef.current;

    if (!canvas || !textLayerElement || shellWidth <= 0) {
      return;
    }

    if (renderGenerationRef.current) {
      renderGenerationRef.current.active = false;
    }

    const renderGeneration = { active: true };

    renderGenerationRef.current = renderGeneration;
    let page: PDFPageProxy | undefined;
    let renderTask: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    let runnerStarted = false;
    let runnerSettled = false;

    onMetrics(pageNumber, { canvasBytes: 0 });

    const scheduledAt = performance.now();
    const scheduledTask = scheduler.schedule(pageNumber, priorityRef.current, async (signal) => {
      runnerStarted = true;
      const executionStartedAt = performance.now();
      const schedulerWaitMs = executionStartedAt - scheduledAt;
      let pageAcquireMs = 0;
      let renderSetupMs = 0;
      let pdfRenderMs = 0;

      try {
        const pageAcquireStartedAt = performance.now();

        page = await pdf.getPage(pageNumber);
        pageAcquireMs = performance.now() - pageAcquireStartedAt;

        if (signal.aborted) {
          return;
        }

        const renderSetupStartedAt = performance.now();
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = shellWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(Math.max(1, window.devicePixelRatio || 1), 2);
        const canvasWidth = Math.ceil(viewport.width * outputScale);
        const canvasHeight = Math.ceil(viewport.height * outputScale);

        setPageRatio(baseViewport.width / baseViewport.height);
        canvas.style.opacity = '0';
        textLayerElement.replaceChildren();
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

        renderSetupMs = performance.now() - renderSetupStartedAt;
        const pdfRenderStartedAt = performance.now();

        renderTask = page.render(renderParameters);
        const cancelRender = () => renderTask?.cancel();

        signal.addEventListener('abort', cancelRender, { once: true });

        try {
          await renderTask.promise;
          pdfRenderMs = performance.now() - pdfRenderStartedAt;
        } finally {
          signal.removeEventListener('abort', cancelRender);
        }

        if (!signal.aborted) {
          try {
            textLayerElement.replaceChildren();
            // PDF.js 6 computes text geometry from this CSS variable. Without
            // matching the TextLayer viewport scale, glyph boxes can drift from
            // the canvas and native selection picks the wrong line.
            textLayerElement.style.setProperty('--total-scale-factor', String(viewport.scale));
            const textContent = await page.getTextContent();

            if (signal.aborted) {
              return;
            }

            textLayer = new TextLayer({
              textContentSource: textContent,
              container: textLayerElement,
              viewport,
            });
            const cancelTextLayer = () => textLayer?.cancel();

            signal.addEventListener('abort', cancelTextLayer, { once: true });

            try {
              await textLayer.render();
            } finally {
              signal.removeEventListener('abort', cancelTextLayer);
            }
          } catch (textError) {
            if (signal.aborted) {
              return;
            }

            textLayerElement.replaceChildren();
            onError(toError(textError, 'Unable to render selectable PDF text.'));
          }

          if (signal.aborted) {
            return;
          }

          canvas.style.opacity = '1';
          canvas.dataset.renderState = 'rendered';

          if (pageNumber === 1) {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                if (!signal.aborted && canvas.isConnected) {
                  performance.mark('docuflow:first-page-painted');
                }
              });
            });
          }

          onMetrics(pageNumber, {
            canvasBytes: canvasWidth * canvasHeight * 4,
            pageAcquireMs,
            renderSetupMs,
            pdfRenderMs,
            schedulerWaitMs,
            renderExecutionMs: performance.now() - executionStartedAt,
            renderRequestMs: performance.now() - scheduledAt,
          });
        }
      } catch (error) {
        if (!signal.aborted) {
          canvas.dataset.renderState = 'error';
          onMetrics(pageNumber, { canvasBytes: 0 });
          onError(toError(error, 'Unable to render this page.'));
        }
      } finally {
        try {
          page?.cleanup();
        } finally {
          runnerSettled = true;

          if (signal.aborted && renderGeneration.active) {
            canvas.width = 0;
            canvas.height = 0;
            delete canvas.dataset.renderState;
          }
        }
      }
    });

    scheduledTaskRef.current = scheduledTask;

    return () => {
      scheduledTask.cancel();
      textLayer?.cancel();
      textLayerElement.replaceChildren();
      scheduledTaskRef.current = null;

      if ((!runnerStarted || runnerSettled) && renderGeneration.active) {
        canvas.width = 0;
        canvas.height = 0;
        delete canvas.dataset.renderState;
      }

      onMetrics(pageNumber, null);
    };
  }, [canvasRef, textLayerRef, onError, onMetrics, pageNumber, pdf, scheduler, shellWidth]);

  return pageRatio;
}
