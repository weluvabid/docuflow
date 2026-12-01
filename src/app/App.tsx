import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import { PerformanceHud } from '../components/metrics/PerformanceHud';
import { Button } from '../components/ui/Button';
import { PdfViewer } from '../components/viewer/PdfViewer';
import { usePdfDocument } from '../hooks/usePdfDocument';
import { useViewerMetrics } from '../hooks/useViewerMetrics';
import { getErrorMessage } from '../lib/errors';

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const {
    pdf,
    fileName,
    isLoading,
    error,
    passwordRequest,
    password,
    setPassword,
    loadFile,
    closeDocument,
    submitPassword,
    cancelPasswordEntry,
    setError,
  } = usePdfDocument();
  const { pageMetrics, schedulerMetrics, fps, onPageMetrics, onSchedulerMetrics, resetMetrics } =
    useViewerMetrics(pdf !== null);

  useEffect(() => {
    if (passwordRequest) {
      passwordInputRef.current?.focus();
    }
  }, [passwordRequest]);

  useEffect(() => {
    if (!pdf) {
      return;
    }

    const handleCloseShortcut = (event: KeyboardEvent) => {
      const target = event.target;
      const isEditing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'));

      if (
        event.key.toLowerCase() !== 'c' ||
        isEditing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }

      event.preventDefault();
      closeDocument();
    };

    document.addEventListener('keydown', handleCloseShortcut);

    return () => document.removeEventListener('keydown', handleCloseShortcut);
  }, [closeDocument, pdf]);

  useEffect(() => {
    resetMetrics();
  }, [pdf, resetMetrics]);

  const handlePageError = useCallback(
    (pageError: Error) => {
      setError(pageError.message);
    },
    [setError],
  );

  const handlePasswordSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitPassword();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];

    if (file) {
      loadFile(file).catch((loadError: unknown) => setError(getErrorMessage(loadError)));
      event.currentTarget.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);

    const file = event.dataTransfer.files[0];

    if (file) {
      loadFile(file).catch((loadError: unknown) => setError(getErrorMessage(loadError)));
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget;

    if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
      setIsDragging(false);
    }
  };

  return (
    <div
      className="flex h-full w-full flex-col bg-stone-100"
      onDragEnter={handleDragEnter}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {pdf ? (
        <a
          className="fixed -top-16 left-4 z-50 rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white shadow-lg outline-2 outline-offset-4 outline-stone-700 transition-[top] focus:top-4 focus:outline-stone-700"
          href="#pdf-pages"
          onClick={() => document.getElementById('pdf-pages')?.focus()}
        >
          Skip to PDF pages
        </a>
      ) : null}

      <header className="z-10 flex h-14.5 shrink-0 items-center justify-between border-b border-stone-200 bg-stone-50/95 px-6 max-sm:h-13 max-sm:px-3.5">
        <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
          <span
            className="grid size-7 place-items-center rounded-md bg-stone-800 text-white"
            aria-hidden="true"
          >
            <svg
              className="size-[17px] stroke-current stroke-[1.4] [stroke-linecap:round] [stroke-linejoin:round]"
              viewBox="0 0 20 20"
              fill="none"
            >
              <path d="M5 2.75h6.1L15.5 7v10.25H5V2.75Z" />
              <path d="M11 2.75V7h4.5M7.75 10h5.5M7.75 13h5.5" />
            </svg>
          </span>
          <span>DocuFlow</span>
        </div>

        {pdf ? (
          <div className="flex min-w-0 items-center gap-4 max-sm:gap-2">
            <span
              className="document-name max-w-[min(40vw,420px)] truncate text-xs text-stone-500 max-sm:max-w-[34vw]"
              title={fileName}
            >
              {fileName}
            </span>
            <button
              type="button"
              className="grid size-8 shrink-0 place-items-center rounded-md text-stone-500 transition-colors hover:bg-stone-200 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-700"
              aria-label="Close document and open a document"
              title="Close document"
              onClick={closeDocument}
            >
              <svg className="size-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="m5 5 10 10M15 5 5 15"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        ) : null}

        <input
          ref={inputRef}
          id="pdf-file-input"
          className="sr-only"
          type="file"
          aria-hidden="true"
          tabIndex={-1}
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
        />
      </header>

      <main
        className="relative min-h-0 flex-1 overflow-hidden"
        aria-label="PDF viewer"
        aria-busy={isLoading && !passwordRequest}
      >
        {pdf ? (
          <PdfViewer
            key={pdf.fingerprints[0] ?? fileName}
            pdf={pdf}
            onMetrics={onPageMetrics}
            onSchedulerMetrics={onSchedulerMetrics}
            onError={handlePageError}
          />
        ) : (
          <div className="flex size-full flex-col overflow-y-auto">
            {passwordRequest ? (
              <div className="flex min-h-full items-center justify-center p-6">
                <form
                  className="flex w-full max-w-80 flex-col items-stretch gap-3 text-left"
                  onSubmit={handlePasswordSubmit}
                >
                  <h1 className="text-center text-base font-semibold tracking-tight text-stone-800">
                    Unlock this PDF
                  </h1>
                  <p
                    className="text-center text-xs text-stone-500"
                    id="password-help"
                    role="status"
                    aria-live="polite"
                  >
                    {passwordRequest.reason === 2
                      ? 'Incorrect password. Try again.'
                      : 'This document requires a password.'}
                  </p>
                  <label className="text-xs font-medium text-stone-600" htmlFor="pdf-password">
                    Password
                  </label>
                  <input
                    ref={passwordInputRef}
                    className="min-h-9.5 rounded-md border border-stone-300 bg-white px-2.5 text-sm text-stone-800 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    id="pdf-password"
                    aria-describedby="password-help"
                    aria-invalid={passwordRequest.reason === 2}
                    autoComplete="current-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.currentTarget.value)}
                  />
                  <div className="flex justify-center gap-2">
                    <Button type="submit" variant="primary">
                      Unlock PDF
                    </Button>
                    <Button type="button" onClick={cancelPasswordEntry}>
                      Cancel
                    </Button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 pb-10 pt-14 max-sm:px-4 max-sm:pt-9">
                <section className="mx-auto mb-10 w-full max-w-2xl text-center max-sm:mb-7">
                  <h1 className="text-3xl font-semibold tracking-tight text-stone-900 max-sm:text-2xl">
                    A faster way through large PDFs.
                  </h1>
                  <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-stone-500 max-sm:text-[13px]">
                    DocuFlow is a high-performance PDF viewer built for large documents. Virtualized
                    rendering keeps navigation responsive, even across thousands of pages.
                  </p>
                  <a
                    className="mt-3 inline-flex text-xs font-medium text-stone-500 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-900"
                    href="https://github.com/weluvabid/docuflow"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    More on GitHub
                  </a>
                </section>

                <section
                  className={`flex min-h-64 flex-1 flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors max-sm:min-h-56 ${
                    isDragging
                      ? 'border-stone-500 bg-stone-200/70'
                      : 'border-stone-300 bg-stone-50/70'
                  }`}
                  aria-label="Open a PDF document"
                >
                  <div
                    className="mb-4 grid size-12 place-items-center rounded-xl border border-stone-200 bg-white text-stone-600"
                    aria-hidden="true"
                  >
                    <svg
                      className="size-6 stroke-current stroke-[1.5] [stroke-linecap:round] [stroke-linejoin:round]"
                      viewBox="0 0 32 32"
                      fill="none"
                    >
                      <path d="M16 21V5m0 0-6 6m6-6 6 6" />
                      <path d="M7 19v7h18v-7" />
                    </svg>
                  </div>
                  <h2
                    className="text-base font-semibold tracking-tight text-stone-800"
                    role={isLoading ? 'status' : undefined}
                  >
                    {isLoading ? 'Opening PDF…' : 'Open a document'}
                  </h2>
                  <p className="my-2.5 text-xs text-stone-500">or choose a file from your device</p>
                  <Button
                    type="button"
                    variant="primary"
                    aria-controls="pdf-file-input"
                    onClick={() => inputRef.current?.click()}
                    disabled={isLoading}
                  >
                    Choose a file
                  </Button>
                  {error ? (
                    <p
                      className="mt-4 max-w-md text-xs text-red-700"
                      role="alert"
                      data-testid="pdf-load-error"
                    >
                      {error}
                    </p>
                  ) : null}

                  <div className="mt-8 flex w-full max-w-md flex-col items-center gap-3 border-t border-stone-200/80 pt-5">
                    <p className="text-xs text-stone-500">Download a sample fixture to try</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {[
                        { label: '10 MB', file: 'docuflow-10mb.pdf' },
                        { label: '100 MB', file: 'docuflow-100mb.pdf' },
                        { label: '500 MB', file: 'docuflow-500mb.pdf' },
                        { label: '1 GB', file: 'docuflow-1000mb.pdf' },
                      ].map(({ label, file }) => (
                        <a
                          key={label}
                          href={`https://github.com/weluvabid/docuflow/releases/download/v1.0.0/${file}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full border border-stone-200 bg-white/80 px-3.5 py-2 text-xs text-stone-600 transition-colors hover:border-stone-400 hover:bg-white hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-700"
                          aria-label={`Download ${label} sample PDF`}
                        >
                          {label}
                        </a>
                      ))}
                    </div>
                    <p className="mt-3 text-[11px] text-stone-400">
                      Keyboard shortcuts:{' '}
                      <kbd className="rounded border border-stone-200 bg-white px-1 py-0.5 font-medium text-stone-500">
                        N
                      </kbd>{' '}
                      next
                      <span aria-hidden="true"> · </span>
                      <kbd className="rounded border border-stone-200 bg-white px-1 py-0.5 font-medium text-stone-500">
                        P
                      </kbd>{' '}
                      previous
                      <span aria-hidden="true"> · </span>
                      <kbd className="rounded border border-stone-200 bg-white px-1 py-0.5 font-medium text-stone-500">
                        C
                      </kbd>{' '}
                      close
                    </p>
                  </div>
                </section>
              </div>
            )}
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
          <div
            className="absolute left-1/2 top-4 z-10 max-w-[min(90%,520px)] -translate-x-1/2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}
      </main>
    </div>
  );
}
