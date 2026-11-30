import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const fixturePath = resolve(
  process.env.DOCUFLOW_FIXTURE ?? 'benchmark-fixtures/docuflow-01000-pages.pdf',
);
const durationMs = Number(process.env.DOCUFLOW_BENCHMARK_DURATION_MS ?? 10_000);

test('records scrolling and rendering metrics for a PDF fixture', async ({ page }) => {
  test.skip(
    !existsSync(fixturePath),
    'Generate fixtures with `pnpm benchmark:fixtures` or set DOCUFLOW_FIXTURE.',
  );

  await page.goto('/');
  const loadError = page.getByTestId('pdf-load-error');

  await page.locator('input[type="file"]').setInputFiles(fixturePath);

  const firstPage = page.locator('canvas[aria-label="Page 1"][data-render-state="rendered"]');
  const loadOutcome = await Promise.race([
    firstPage.waitFor({ state: 'attached', timeout: 30_000 }).then(() => 'loaded' as const),
    loadError.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const),
  ]);

  if (loadOutcome === 'error') {
    throw new Error(`PDF failed to load: ${(await loadError.textContent())?.trim()}`);
  }

  await page.waitForFunction(
    () => performance.getEntriesByName('docuflow:first-page-painted', 'mark').length > 0,
    undefined,
    { timeout: 15_000 },
  );

  const scrollMeasurements = await page.evaluate(
    async ({ duration }: { duration: number }) => {
      const scrollport = document.querySelector<HTMLElement>('.viewer-scrollport');

      if (!scrollport) {
        throw new Error('PDF viewer scrollport was not found.');
      }

      const frameIntervals: number[] = [];
      const longTasks: number[] = [];
      let previousFrame = 0;
      let frameCount = 0;
      let observer: PerformanceObserver | undefined;

      if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            longTasks.push(entry.duration);
          }
        });
        observer.observe({ type: 'longtask', buffered: false });
      }

      const openStart = performance.getEntriesByName('docuflow:document-open-start', 'mark').at(-1);
      const documentReady = performance.getEntriesByName('docuflow:document-ready', 'mark').at(-1);
      const firstPaint = performance.getEntriesByName('docuflow:first-page-painted', 'mark').at(-1);
      const firstPagePaintMs =
        openStart && firstPaint ? firstPaint.startTime - openStart.startTime : null;
      const documentReadyMs =
        openStart && documentReady ? documentReady.startTime - openStart.startTime : null;

      const startedAt = performance.now();
      const maxScroll = Math.max(0, scrollport.scrollHeight - scrollport.clientHeight);
      const travelDistance = maxScroll * 0.8;

      await new Promise<void>((resolve) => {
        const sample = (timestamp: number) => {
          if (previousFrame > 0) {
            frameIntervals.push(timestamp - previousFrame);
          }

          previousFrame = timestamp;
          frameCount += 1;

          const elapsed = timestamp - startedAt;
          const cycle = (elapsed % duration) / duration;
          const progress = cycle <= 0.5 ? cycle * 2 : (1 - cycle) * 2;

          scrollport.scrollTop = travelDistance * progress;

          if (elapsed < duration) {
            requestAnimationFrame(sample);
          } else {
            resolve();
          }
        };

        requestAnimationFrame(sample);
      });

      observer?.disconnect();
      frameIntervals.sort((left, right) => left - right);

      const percentile = (value: number) => {
        const index = Math.min(
          frameIntervals.length - 1,
          Math.max(0, Math.ceil(frameIntervals.length * value) - 1),
        );

        return frameIntervals[index] ?? 0;
      };

      const metric = (name: string) => {
        return document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim() ?? 'n/a';
      };

      const elapsedMs = performance.now() - startedAt;

      return {
        durationMs: Math.round(elapsedMs),
        rafCallbacks: frameCount,
        rafCallbacksPerSecond: Number(((frameIntervals.length * 1000) / elapsedMs).toFixed(2)),
        rafIntervalP50Ms: Number(percentile(0.5).toFixed(2)),
        rafIntervalP95Ms: Number(percentile(0.95).toFixed(2)),
        longTaskCount: longTasks.length,
        longestTaskMs: Number(Math.max(0, ...longTasks).toFixed(2)),
        documentReadyMs: documentReadyMs === null ? null : Number(documentReadyMs.toFixed(2)),
        firstPagePaintMs: firstPagePaintMs === null ? null : Number(firstPagePaintMs.toFixed(2)),
        pageAcquireP95: metric('page-acquire-p95'),
        renderSetupP95: metric('render-setup-p95'),
        pdfRenderP95: metric('pdf-render-p95'),
        schedulerWaitP95: metric('scheduler-wait-p95'),
        renderExecutionP95: metric('render-execution-p95'),
        renderRequestP95: metric('render-request-p95'),
      };
    },
    { duration: durationMs },
  );

  // Final-state diagnostics are sampled after the timed scroll window. This wait
  // is deliberately excluded from duration, frame cadence, and long-task metrics.
  await page.evaluate(() => {
    const scrollport = document.querySelector<HTMLElement>('.viewer-scrollport');

    if (!scrollport) {
      throw new Error('PDF viewer scrollport was not found.');
    }

    scrollport.scrollTop = 0;
  });

  await page.waitForFunction(
    () => {
      const metric = (name: string) =>
        document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim();
      const firstPage = document.querySelector(
        'canvas[aria-label="Page 1"][data-render-state="rendered"]',
      );

      return (
        firstPage !== null && metric('active-renders') === '0' && metric('queued-renders') === '0'
      );
    },
    undefined,
    { timeout: 15_000 },
  );

  const finalState = await page.evaluate(() => {
    const metric = (name: string) =>
      document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim() ?? 'n/a';

    return {
      renderedPages: metric('rendered-pages'),
      canvasMemory: metric('canvas-memory'),
      activeRenders: metric('active-renders'),
      queuedRenders: metric('queued-renders'),
    };
  });

  const measurements = { ...scrollMeasurements, ...finalState };

  process.stdout.write(`\nDocuFlow benchmark: ${JSON.stringify(measurements, null, 2)}\n`);
  expect(measurements.rafCallbacks).toBeGreaterThan(0);
  expect(measurements.activeRenders).toBe('0');
  expect(measurements.queuedRenders).toBe('0');
  expect(measurements.renderedPages).not.toBe('0');
});
