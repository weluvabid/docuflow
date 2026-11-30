import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { toError } from '../lib/errors';

export function usePdfPageGeometry(pdf: PDFDocumentProxy, onError: (error: Error) => void): number {
  const [pageRatio, setPageRatio] = useState(0.773);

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
        onError(toError(error, 'Unable to inspect the first page.'));
      }
    });

    return () => {
      active = false;
    };
  }, [onError, pdf]);

  return pageRatio;
}
