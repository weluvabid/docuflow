import { useState } from 'react';
import { formatBytes } from '../../lib/formatBytes';

const METRIC_LABEL_CLASSES = 'text-[11px] text-stone-400';
const METRIC_VALUE_CLASSES = 'text-sm font-semibold tabular-nums tracking-tight text-stone-100';

export interface PerformanceHudProps {
  fps: number;
  renderedPages: number;
  canvasMemoryBytes: number;
  pageAcquireP95Ms: number;
  renderSetupP95Ms: number;
  pdfRenderP95Ms: number;
  schedulerWaitP95Ms: number;
  renderExecutionP95Ms: number;
  renderRequestP95Ms: number;
  activeRenders: number;
  queuedRenders: number;
}

export function PerformanceHud(props: PerformanceHudProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { fps, pdfRenderP95Ms } = props;

  return (
    <aside
      className="performance-hud absolute bottom-4 right-4 z-20 max-sm:bottom-2.5 max-sm:right-2.5"
      aria-label="Rendering performance"
    >
      <div className="relative">
        <div className="flex items-center gap-3 rounded-lg border border-stone-700 bg-stone-900/95 px-3 py-2 text-stone-100 shadow-lg backdrop-blur">
          <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
          <span className="text-xs tabular-nums" data-metric="raf-rate">
            {fps} <span className="text-stone-400">rAF/s</span>
          </span>
          <span className="text-xs tabular-nums" data-metric="pdf-render-p95">
            {pdfRenderP95Ms.toFixed(1)} <span className="text-stone-400">ms p95</span>
          </span>
          <button
            type="button"
            className="grid size-6 place-items-center rounded text-stone-300 transition-colors hover:bg-stone-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label={isExpanded ? 'Hide performance details' : 'Show performance details'}
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((expanded) => !expanded)}
          >
            <svg
              className={`size-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m3.5 6 4.5 4 4.5-4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
        <div
          hidden={!isExpanded}
          className="absolute bottom-full right-0 mb-2 w-64 rounded-lg border border-stone-700 bg-stone-900/98 p-3 text-stone-100 shadow-xl backdrop-blur"
        >
          <h2 className="mb-3 text-xs font-semibold">Performance details</h2>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3">
            <Metric label="Rendered pages" value={props.renderedPages} testId="rendered-pages" />
            <Metric
              label="Canvas memory"
              value={formatBytes(props.canvasMemoryBytes)}
              testId="canvas-memory"
            />
            <Metric
              label="Page acquire p95"
              value={`${props.pageAcquireP95Ms.toFixed(1)} ms`}
              testId="page-acquire-p95"
            />
            <Metric
              label="Render setup p95"
              value={`${props.renderSetupP95Ms.toFixed(1)} ms`}
              testId="render-setup-p95"
            />
            <Metric
              label="Scheduler wait p95"
              value={`${props.schedulerWaitP95Ms.toFixed(1)} ms`}
              testId="scheduler-wait-p95"
            />
            <Metric
              label="Render execution p95"
              value={`${props.renderExecutionP95Ms.toFixed(1)} ms`}
              testId="render-execution-p95"
            />
            <Metric
              label="Render request p95"
              value={`${props.renderRequestP95Ms.toFixed(1)} ms`}
              testId="render-request-p95"
            />
            <Metric label="Active renders" value={props.activeRenders} testId="active-renders" />
            <Metric label="Queued renders" value={props.queuedRenders} testId="queued-renders" />
          </dl>
        </div>
      </div>
    </aside>
  );
}

function Metric({
  label,
  value,
  testId,
}: {
  label: string;
  value: string | number;
  testId: string;
}) {
  return (
    <div className="min-w-0">
      <dt className={METRIC_LABEL_CLASSES}>{label}</dt>
      <dd className={METRIC_VALUE_CLASSES} data-metric={testId}>
        {value}
      </dd>
    </div>
  );
}
