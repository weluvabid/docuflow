import * as pdfjs from 'pdfjs-dist';
import pdfRendererUrl from 'pdfjs-dist/build/pdf.renderer.mjs?url';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
pdfjs.GlobalWorkerOptions.rendererSrc = pdfRendererUrl;

export { pdfjs };
