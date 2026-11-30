import { formatBytes } from '../../lib/formatBytes';

const METRIC_LABEL_CLASSES = 'mb-1 text-xs text-stone-400';
const METRIC_VALUE_CLASSES =
  'm-0 text-base font-semibold tabular-nums tracking-tight max-sm:text-sm';

export interface PerformanceHudProps {
  fps: number;
  renderedPages: number;
  canvasMemoryBytes: number;
  renderP95Ms: number;
  activeRenders: number;
  queuedRenders: number;
}

export function PerformanceHud({
  fps,
  renderedPages,
  canvasMemoryBytes,
  renderP95Ms,
  activeRenders,
  queuedRenders,
}: PerformanceHudProps) {
  return (
    <aside
      className="performance-hud absolute bottom-5 right-5 z-10 w-52 rounded-xl border border-white/10 bg-stone-900/95 p-3 text-stone-100 shadow-xl backdrop-blur-xl max-sm:bottom-2.5 max-sm:right-2.5 max-sm:w-44 max-sm:p-2.5"
      aria-label="Rendering performance"
    >
      <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold">
        <span
          className="size-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50"
          aria-hidden="true"
        />
        <span>Performance</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-2.5">
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>FPS</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="fps">
            {fps}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>Rendered pages</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="rendered-pages">
            {renderedPages}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>Canvas memory</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="canvas-memory">
            {formatBytes(canvasMemoryBytes)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>Render p95</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="render-p95">
            {renderP95Ms.toFixed(1)} ms
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>Active renders</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="active-renders">
            {activeRenders}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={METRIC_LABEL_CLASSES}>Queued renders</dt>
          <dd className={METRIC_VALUE_CLASSES} data-metric="queued-renders">
            {queuedRenders}
          </dd>
        </div>
      </dl>
    </aside>
  );
}
