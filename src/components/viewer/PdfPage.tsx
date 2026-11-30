import { memo, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { RenderScheduler } from '../../engine/scheduling/RenderScheduler';
import { useElementWidth } from '../../hooks/useElementWidth';
import { usePdfPageRender } from '../../hooks/usePdfPageRender';
import type { PageRenderMetric } from '../../lib/renderMetrics';

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  priority: number;
  placeholderRatio: number;
  scheduler: RenderScheduler;
  onMetrics: (pageNumber: number, metric: PageRenderMetric | null) => void;
  onError: (error: Error) => void;
}

function PdfPageComponent({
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
  const textLayerRef = useRef<HTMLDivElement>(null);
  const shellWidth = useElementWidth(shellRef, true);
  const pageRatio = usePdfPageRender({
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
  });

  return (
    <div className="pdf-page-shell" ref={shellRef}>
      <div className="w-full bg-white" style={{ aspectRatio: `${pageRatio}` }} aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className="pdf-page-canvas"
        role="img"
        aria-label={`Page ${pageNumber}`}
      />
      <div ref={textLayerRef} className="textLayer pdf-page-text-layer" aria-hidden="true" />
    </div>
  );
}

export const PdfPage = memo(PdfPageComponent);
