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
  const initialRenderStartedAt = Date.now();

  await page.locator('input[type="file"]').setInputFiles(fixturePath);

  const hud = page.locator('.performance-hud');
  const loadError = page.getByTestId('pdf-load-error');
  const loadOutcome = await Promise.race([
    hud.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'loaded' as const),
    loadError.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const),
  ]);

  if (loadOutcome === 'error') {
    throw new Error(`PDF failed to load: ${(await loadError.textContent())?.trim()}`);
  }

  await expect(page.locator('[data-metric="rendered-pages"]')).not.toHaveText('0', {
    timeout: 15_000,
  });
  const firstPageRenderMs = Date.now() - initialRenderStartedAt;

  const measurements = await page.evaluate(
    async ({ duration, firstPageRenderMs }: { duration: number; firstPageRenderMs: number }) => {
      const scrollport = document.querySelector<HTMLElement>('.viewer-scrollport');

      if (!scrollport) {
        throw new Error('PDF viewer scrollport was not found.');
      }

      const frameIntervals: number[] = [];
      const longTasks: number[] = [];
      let previousFrame = 0;
      let frameCount = 0;
      let direction = 1;
      let observer: PerformanceObserver | undefined;

      if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            longTasks.push(entry.duration);
          }
        });
        observer.observe({ type: 'longtask', buffered: false });
      }

      const startedAt = performance.now();

      await new Promise<void>((resolve) => {
        const sample = (timestamp: number) => {
          if (previousFrame > 0) {
            frameIntervals.push(timestamp - previousFrame);
          }

          previousFrame = timestamp;
          frameCount += 1;
          scrollport.scrollTop += direction * 18;

          if (scrollport.scrollTop >= scrollport.scrollHeight - scrollport.clientHeight) {
            direction = -1;
          } else if (scrollport.scrollTop <= 0) {
            direction = 1;
          }

          if (timestamp - startedAt < duration) {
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
          Math.floor(frameIntervals.length * value),
        );

        return frameIntervals[index] ?? 0;
      };

      const metric = (name: string) => {
        return document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim() ?? 'n/a';
      };

      const elapsedMs = performance.now() - startedAt;

      return {
        durationMs: Math.round(elapsedMs),
        frames: frameCount,
        averageFps: Number(((frameCount * 1000) / elapsedMs).toFixed(2)),
        frameTimeP50Ms: Number(percentile(0.5).toFixed(2)),
        frameTimeP95Ms: Number(percentile(0.95).toFixed(2)),
        longTaskCount: longTasks.length,
        longestTaskMs: Number(Math.max(0, ...longTasks).toFixed(2)),
        firstPageRenderMs,
        renderedPages: metric('rendered-pages'),
        canvasMemory: metric('canvas-memory'),
        renderP95: metric('render-p95'),
        activeRenders: metric('active-renders'),
        queuedRenders: metric('queued-renders'),
      };
    },
    { duration: durationMs, firstPageRenderMs },
  );

  process.stdout.write(`\nDocuFlow benchmark: ${JSON.stringify(measurements, null, 2)}\n`);
  expect(measurements.frames).toBeGreaterThan(0);
});
