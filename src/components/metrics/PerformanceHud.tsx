import { formatBytes } from '../../lib/formatBytes';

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
    <aside className="performance-hud" aria-label="Rendering performance">
      <div className="hud-heading">
        <span className="hud-indicator" aria-hidden="true" />
        <span>Performance</span>
      </div>
      <dl className="hud-metrics">
        <div>
          <dt>FPS</dt>
          <dd data-metric="fps">{fps}</dd>
        </div>
        <div>
          <dt>Rendered pages</dt>
          <dd data-metric="rendered-pages">{renderedPages}</dd>
        </div>
        <div>
          <dt>Canvas memory</dt>
          <dd data-metric="canvas-memory">{formatBytes(canvasMemoryBytes)}</dd>
        </div>
        <div>
          <dt>Render p95</dt>
          <dd data-metric="render-p95">{renderP95Ms.toFixed(1)} ms</dd>
        </div>
        <div>
          <dt>Active renders</dt>
          <dd data-metric="active-renders">{activeRenders}</dd>
        </div>
        <div>
          <dt>Queued renders</dt>
          <dd data-metric="queued-renders">{queuedRenders}</dd>
        </div>
      </dl>
    </aside>
  );
}
