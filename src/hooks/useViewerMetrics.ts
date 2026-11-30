import { useCallback, useEffect, useRef, useState } from 'react';
import type { SchedulerSnapshot } from '../engine/scheduling/RenderScheduler';
import { RollingSampleWindow } from '../lib/renderMetrics';
import type { PageMetricsSnapshot, PageRenderMetric } from '../lib/renderMetrics';

const EMPTY_PAGE_METRICS: PageMetricsSnapshot = {
  renderedPages: 0,
  canvasMemoryBytes: 0,
  pageAcquireP95Ms: 0,
  renderSetupP95Ms: 0,
  pdfRenderP95Ms: 0,
  schedulerWaitP95Ms: 0,
  renderExecutionP95Ms: 0,
  renderRequestP95Ms: 0,
};

const EMPTY_SCHEDULER_METRICS: SchedulerSnapshot = { active: 0, queued: 0 };

export function useViewerMetrics(active: boolean) {
  const pageMetricsRef = useRef<Map<number, PageRenderMetric> | null>(null);
  const pageAcquireDurationsRef = useRef<RollingSampleWindow | null>(null);
  const renderSetupDurationsRef = useRef<RollingSampleWindow | null>(null);
  const pdfRenderDurationsRef = useRef<RollingSampleWindow | null>(null);
  const schedulerWaitDurationsRef = useRef<RollingSampleWindow | null>(null);
  const renderExecutionDurationsRef = useRef<RollingSampleWindow | null>(null);
  const renderRequestDurationsRef = useRef<RollingSampleWindow | null>(null);

  const [pageMetrics, setPageMetrics] = useState(EMPTY_PAGE_METRICS);
  const pageMetricsSnapshotRef = useRef(EMPTY_PAGE_METRICS);
  const [schedulerMetrics, setSchedulerMetrics] = useState(EMPTY_SCHEDULER_METRICS);
  const [fps, setFps] = useState(0);

  const onPageMetrics = useCallback((pageNumber: number, metric: PageRenderMetric | null) => {
    const pageMetricsMap =
      pageMetricsRef.current ?? (pageMetricsRef.current = new Map<number, PageRenderMetric>());
    const pageAcquireDurations =
      pageAcquireDurationsRef.current ??
      (pageAcquireDurationsRef.current = new RollingSampleWindow(200));
    const renderSetupDurations =
      renderSetupDurationsRef.current ??
      (renderSetupDurationsRef.current = new RollingSampleWindow(200));
    const pdfRenderDurations =
      pdfRenderDurationsRef.current ??
      (pdfRenderDurationsRef.current = new RollingSampleWindow(200));
    const schedulerWaitDurations =
      schedulerWaitDurationsRef.current ??
      (schedulerWaitDurationsRef.current = new RollingSampleWindow(200));
    const renderExecutionDurations =
      renderExecutionDurationsRef.current ??
      (renderExecutionDurationsRef.current = new RollingSampleWindow(200));
    const renderRequestDurations =
      renderRequestDurationsRef.current ??
      (renderRequestDurationsRef.current = new RollingSampleWindow(200));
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

      if (metric.pageAcquireMs !== undefined) {
        pageAcquireDurations.push(metric.pageAcquireMs);
      }

      if (metric.renderSetupMs !== undefined) {
        renderSetupDurations.push(metric.renderSetupMs);
      }

      if (metric.pdfRenderMs !== undefined) {
        pdfRenderDurations.push(metric.pdfRenderMs);
      }

      if (metric.schedulerWaitMs !== undefined) {
        schedulerWaitDurations.push(metric.schedulerWaitMs);
      }

      if (metric.renderExecutionMs !== undefined) {
        renderExecutionDurations.push(metric.renderExecutionMs);
      }

      if (metric.renderRequestMs !== undefined) {
        renderRequestDurations.push(metric.renderRequestMs);
      }
    } else {
      pageMetricsMap.delete(pageNumber);
    }

    const nextMetrics = {
      renderedPages,
      canvasMemoryBytes,
      pageAcquireP95Ms: pageAcquireDurations.percentile(0.95),
      renderSetupP95Ms: renderSetupDurations.percentile(0.95),
      pdfRenderP95Ms: pdfRenderDurations.percentile(0.95),
      schedulerWaitP95Ms: schedulerWaitDurations.percentile(0.95),
      renderExecutionP95Ms: renderExecutionDurations.percentile(0.95),
      renderRequestP95Ms: renderRequestDurations.percentile(0.95),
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
    pageAcquireDurationsRef.current?.reset();
    renderSetupDurationsRef.current?.reset();
    pdfRenderDurationsRef.current?.reset();
    schedulerWaitDurationsRef.current?.reset();
    renderExecutionDurationsRef.current?.reset();
    renderRequestDurationsRef.current?.reset();
    pageMetricsSnapshotRef.current = EMPTY_PAGE_METRICS;
    setPageMetrics(EMPTY_PAGE_METRICS);
    setSchedulerMetrics(EMPTY_SCHEDULER_METRICS);
    setFps(0);
  }, []);

  return { pageMetrics, schedulerMetrics, fps, onPageMetrics, onSchedulerMetrics, resetMetrics };
}
