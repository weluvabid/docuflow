import { useCallback, useEffect, useRef, useState } from 'react';
import type { SchedulerSnapshot } from '../engine/scheduling/RenderScheduler';
import { RollingSampleWindow } from '../lib/renderMetrics';
import type { PageMetricsSnapshot, PageRenderMetric } from '../lib/renderMetrics';

const EMPTY_PAGE_METRICS: PageMetricsSnapshot = {
  renderedPages: 0,
  canvasMemoryBytes: 0,
  renderP95Ms: 0,
};

const EMPTY_SCHEDULER_METRICS: SchedulerSnapshot = { active: 0, queued: 0 };

export function useViewerMetrics(active: boolean) {
  const pageMetricsRef = useRef<Map<number, PageRenderMetric> | null>(null);
  const renderDurationsRef = useRef<RollingSampleWindow | null>(null);

  const [pageMetrics, setPageMetrics] = useState(EMPTY_PAGE_METRICS);
  const pageMetricsSnapshotRef = useRef(EMPTY_PAGE_METRICS);
  const [schedulerMetrics, setSchedulerMetrics] = useState(EMPTY_SCHEDULER_METRICS);
  const [fps, setFps] = useState(0);

  const onPageMetrics = useCallback((pageNumber: number, metric: PageRenderMetric | null) => {
    const pageMetricsMap =
      pageMetricsRef.current ?? (pageMetricsRef.current = new Map<number, PageRenderMetric>());
    const renderDurations =
      renderDurationsRef.current ?? (renderDurationsRef.current = new RollingSampleWindow(200));
    const previousMetric = pageMetricsMap.get(pageNumber);

    if (!previousMetric && !metric) {
      return;
    }

    let renderedPages = pageMetricsSnapshotRef.current.renderedPages;
    let canvasMemoryBytes = pageMetricsSnapshotRef.current.canvasMemoryBytes;

    if (previousMetric) {
      canvasMemoryBytes -= previousMetric.canvasBytes;
      renderedPages -= previousMetric.canvasBytes > 0 ? 1 : 0;
    }

    if (metric) {
      pageMetricsMap.set(pageNumber, metric);
      canvasMemoryBytes += metric.canvasBytes;
      renderedPages += metric.canvasBytes > 0 ? 1 : 0;

      if (metric.renderDurationMs !== undefined) {
        renderDurations.push(metric.renderDurationMs);
      }
    } else {
      pageMetricsMap.delete(pageNumber);
    }

    const nextMetrics = {
      renderedPages,
      canvasMemoryBytes,
      renderP95Ms:
        metric?.renderDurationMs === undefined
          ? pageMetricsSnapshotRef.current.renderP95Ms
          : renderDurations.percentile(0.95),
    };

    pageMetricsSnapshotRef.current = nextMetrics;
    setPageMetrics(nextMetrics);
  }, []);

  const onSchedulerMetrics = useCallback((metrics: SchedulerSnapshot) => {
    setSchedulerMetrics(metrics);
  }, []);

  useEffect(() => {
    if (!active) {
      return;
    }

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
  }, [active]);

  const resetMetrics = useCallback(() => {
    pageMetricsRef.current?.clear();
    renderDurationsRef.current?.reset();
    pageMetricsSnapshotRef.current = EMPTY_PAGE_METRICS;
    setPageMetrics(EMPTY_PAGE_METRICS);
    setSchedulerMetrics(EMPTY_SCHEDULER_METRICS);
    setFps(0);
  }, []);

  return { pageMetrics, schedulerMetrics, fps, onPageMetrics, onSchedulerMetrics, resetMetrics };
}
