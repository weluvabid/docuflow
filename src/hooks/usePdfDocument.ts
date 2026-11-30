import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { getErrorMessage } from '../lib/errors';
import { isSupportedPdf } from '../lib/files';
import { pdfjs } from '../lib/pdf';

interface PasswordRequest {
  updatePassword: (password: string) => void;
  reason: number;
}

export function usePdfDocument() {
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const pendingDestroyRef = useRef<Promise<void> | null>(null);
  const loadSequenceRef = useRef(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [passwordRequest, setPasswordRequest] = useState<PasswordRequest | null>(null);
  const [password, setPassword] = useState('');

  const loadFile = useCallback(async (file: File) => {
    if (!isSupportedPdf(file)) {
      setError('Choose a PDF file.');

      return;
    }

    performance.clearMarks('docuflow:document-open-start');
    performance.clearMarks('docuflow:document-ready');
    performance.clearMarks('docuflow:first-page-painted');
    performance.mark('docuflow:document-open-start');

    const sequence = ++loadSequenceRef.current;
    const previousTask = loadingTaskRef.current;
    const pendingDestroy = pendingDestroyRef.current;

    loadingTaskRef.current = null;
    setError('');
    setPasswordRequest(null);
    setPassword('');
    setIsLoading(true);
    setPdf(null);

    try {
      await Promise.all([previousTask?.destroy(), pendingDestroy]);

      if (pendingDestroyRef.current === pendingDestroy) {
        pendingDestroyRef.current = null;
      }

      if (sequence !== loadSequenceRef.current) {
        return;
      }

      const data = new Uint8Array(await file.arrayBuffer());

      if (sequence !== loadSequenceRef.current) {
        return;
      }

      const loadingTask = pdfjs.getDocument({ data });

      loadingTask.onPassword = (updatePassword: (password: string) => void, reason: number) => {
        if (sequence === loadSequenceRef.current) {
          setPasswordRequest({ updatePassword, reason });
        }
      };
      loadingTaskRef.current = loadingTask;

      const document = await loadingTask.promise;

      if (sequence !== loadSequenceRef.current) {
        await loadingTask.destroy();

        return;
      }

      performance.mark('docuflow:document-ready');
      setPdf(document);
      setFileName(file.name);
    } catch (loadError) {
      if (sequence === loadSequenceRef.current) {
        setPasswordRequest(null);
        setError(getErrorMessage(loadError));
      }
    } finally {
      if (sequence === loadSequenceRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const closeDocument = useCallback(() => {
    loadSequenceRef.current += 1;

    const loadingTask = loadingTaskRef.current;

    loadingTaskRef.current = null;
    setPdf(null);
    setFileName('');
    setIsLoading(false);
    setError('');
    setPasswordRequest(null);
    setPassword('');

    if (!loadingTask) {
      return;
    }

    const destroyPromise = loadingTask.destroy();

    pendingDestroyRef.current = destroyPromise;

    void destroyPromise
      .catch((destroyError: unknown) => {
        console.error('Failed to release the PDF document resources.', destroyError);
      })
      .finally(() => {
        if (pendingDestroyRef.current === destroyPromise) {
          pendingDestroyRef.current = null;
        }
      });
  }, []);

  const submitPassword = useCallback(() => {
    if (!passwordRequest) {
      return;
    }

    const request = passwordRequest;

    // Clear the old prompt before PDF.js can synchronously request a retry.
    setPasswordRequest(null);
    setPassword('');
    request.updatePassword(password);
  }, [password, passwordRequest]);

  const cancelPasswordEntry = useCallback(() => {
    loadSequenceRef.current += 1;

    const loadingTask = loadingTaskRef.current;

    loadingTaskRef.current = null;
    setPasswordRequest(null);
    setPassword('');
    setIsLoading(false);
    setError('Password entry cancelled.');

    if (!loadingTask) {
      return;
    }

    const destroyPromise = loadingTask.destroy();

    pendingDestroyRef.current = destroyPromise;

    void destroyPromise
      .catch((destroyError: unknown) => {
        console.error('Failed to release the password-protected PDF resources.', destroyError);
      })
      .finally(() => {
        if (pendingDestroyRef.current === destroyPromise) {
          pendingDestroyRef.current = null;
        }
      });
  }, []);

  useEffect(() => {
    return () => {
      loadSequenceRef.current += 1;

      const loadingTask = loadingTaskRef.current;

      loadingTaskRef.current = null;

      const destroyPromise = loadingTask?.destroy() ?? pendingDestroyRef.current;

      destroyPromise?.catch((destroyError: unknown) => {
        console.error('Failed to release the PDF document resources.', destroyError);
      });
    };
  }, []);

  return {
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
  };
}
