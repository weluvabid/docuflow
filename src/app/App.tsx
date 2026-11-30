import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { PerformanceHud } from '../components/metrics/PerformanceHud';
import type { PageRenderMetric } from '../components/viewer/PdfPage';
import { PdfViewer } from '../components/viewer/PdfViewer';
import type { SchedulerSnapshot } from '../engine/scheduling/RenderScheduler';
import { pdfjs } from '../lib/pdf';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = error.message;

    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }

  return typeof error === 'string' && error.trim()
    ? error
    : 'Unable to open this PDF. Check that the file is a valid, readable PDF.';
}

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const loadSequenceRef = useRef(0);
  const pageMetricsRef = useRef(new Map<number, PageRenderMetric>());
  const renderDurationsRef = useRef<number[]>([]);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState('');
  const [fps, setFps] = useState(0);
  const [pageMetrics, setPageMetrics] = useState({
    renderedPages: 0,
    canvasMemoryBytes: 0,
    renderP95Ms: 0,
  });
  const [schedulerMetrics, setSchedulerMetrics] = useState<SchedulerSnapshot>({
    active: 0,
    queued: 0,
  });

  const loadFile = useCallback(async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF file.');

      return;
    }

    const sequence = ++loadSequenceRef.current;
    const previousTask = loadingTaskRef.current;

    loadingTaskRef.current = null;

    setError('');
    setIsLoading(true);
    setPdf(null);
    pageMetricsRef.current.clear();
    renderDurationsRef.current = [];
    setPageMetrics({ renderedPages: 0, canvasMemoryBytes: 0, renderP95Ms: 0 });
    setSchedulerMetrics({ active: 0, queued: 0 });

    try {
      await previousTask?.destroy();

      if (sequence !== loadSequenceRef.current) {
        return;
      }

      const data = new Uint8Array(await file.arrayBuffer());

      if (sequence !== loadSequenceRef.current) {
        return;
      }

      const loadingTask = pdfjs.getDocument({ data });

      loadingTaskRef.current = loadingTask;
      const document = await loadingTask.promise;

      if (sequence !== loadSequenceRef.current) {
        await loadingTask.destroy();

        return;
      }

      loadingTaskRef.current = loadingTask;
      setPdf(document);
      setFileName(file.name);
    } catch (loadError) {
      if (sequence === loadSequenceRef.current) {
        setError(getErrorMessage(loadError));
      }
    } finally {
      if (sequence === loadSequenceRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];

    if (file) {
      loadFile(file).catch((loadError: unknown) => setError(getErrorMessage(loadError)));
      event.currentTarget.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);

    const file = event.dataTransfer.files[0];

    if (file) {
      loadFile(file).catch((loadError: unknown) => setError(getErrorMessage(loadError)));
    }
  };

  const handlePageMetrics = useCallback((pageNumber: number, metric: PageRenderMetric | null) => {
    if (metric) {
      pageMetricsRef.current.set(pageNumber, metric);

      if (metric.renderDurationMs !== undefined) {
        renderDurationsRef.current.push(metric.renderDurationMs);

        if (renderDurationsRef.current.length > 200) {
          renderDurationsRef.current.shift();
        }
      }
    } else {
      pageMetricsRef.current.delete(pageNumber);
    }

    let renderedPages = 0;
    let canvasMemoryBytes = 0;
    const sortedDurations = [...renderDurationsRef.current].sort((left, right) => left - right);
    const p95Index = Math.max(0, Math.ceil(sortedDurations.length * 0.95) - 1);
    const renderP95Ms = sortedDurations[p95Index] ?? 0;

    for (const entry of pageMetricsRef.current.values()) {
      if (entry.canvasBytes > 0) {
        renderedPages += 1;
      }

      canvasMemoryBytes += entry.canvasBytes;
    }

    setPageMetrics({ renderedPages, canvasMemoryBytes, renderP95Ms });
  }, []);

  const handleSchedulerMetrics = useCallback((metrics: SchedulerSnapshot) => {
    setSchedulerMetrics(metrics);
  }, []);

  const handlePageError = useCallback((pageError: Error) => {
    setError(pageError.message);
  }, []);

  useEffect(() => {
    let frameId = 0;
    let frames = 0;
    let lastSample = performance.now();

    const measure = (now: number) => {
      frames += 1;

      if (now - lastSample >= 500) {
        setFps(Math.round((frames * 1000) / (now - lastSample)));
        frames = 0;
        lastSample = now;
      }

      frameId = requestAnimationFrame(measure);
    };

    frameId = requestAnimationFrame(measure);

    return () => cancelAnimationFrame(frameId);
  }, []);

  useEffect(
    () => () => {
      loadSequenceRef.current += 1;

      const loadingTask = loadingTaskRef.current;

      loadingTaskRef.current = null;

      loadingTask?.destroy().catch((destroyError: unknown) => {
        console.error('Failed to release the PDF document resources.', destroyError);
      });
    },
    [],
  );

  return (
    <main
      className="app-shell"
      onDragEnter={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        const nextTarget = event.relatedTarget;

        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      <header className="app-header">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="none">
              <path d="M5 2.75h6.1L15.5 7v10.25H5V2.75Z" />
              <path d="M11 2.75V7h4.5M7.75 10h5.5M7.75 13h5.5" />
            </svg>
          </span>
          <span>DocuFlow</span>
        </div>
        {pdf ? (
          <div className="document-actions">
            <span className="document-name" title={fileName}>
              {fileName}
            </span>
            <button className="open-button" onClick={() => inputRef.current?.click()} type="button">
              Open PDF
            </button>
          </div>
        ) : null}
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
        />
      </header>

      <section className="viewer-stage" aria-label="PDF viewer">
        {pdf ? (
          <PdfViewer
            pdf={pdf}
            onMetrics={handlePageMetrics}
            onSchedulerMetrics={handleSchedulerMetrics}
            onError={handlePageError}
          />
        ) : (
          <div className={`empty-state${isDragging ? ' empty-state-active' : ''}`}>
            <div className="upload-icon" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M16 21V5m0 0-6 6m6-6 6 6" />
                <path d="M7 19v7h18v-7" />
              </svg>
            </div>
            <h1 role={isLoading ? 'status' : undefined}>
              {isLoading ? 'Opening PDF…' : 'Drop a PDF to get started'}
            </h1>
            <p>or</p>
            <button
              className="primary-button"
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isLoading}
            >
              Choose a file
            </button>
            {error ? (
              <p className="error-message" role="alert" data-testid="pdf-load-error">
                {error}
              </p>
            ) : null}
          </div>
        )}
        {pdf ? (
          <PerformanceHud
            {...pageMetrics}
            fps={fps}
            activeRenders={schedulerMetrics.active}
            queuedRenders={schedulerMetrics.queued}
          />
        ) : null}
        {pdf && error ? (
          <div className="viewer-error" role="alert">
            {error}
          </div>
        ) : null}
      </section>
    </main>
  );
}
