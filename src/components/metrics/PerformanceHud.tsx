import { formatBytes } from '../../lib/formatBytes';

export interface PerformanceHudProps {
  fps: number;
  renderedPages: number;
  canvasMemoryBytes: number;
  activeRenders: number;
}

export function PerformanceHud({
  fps,
  renderedPages,
  canvasMemoryBytes,
  activeRenders,
}: PerformanceHudProps) {
  return (
    <aside className="performance-hud" aria-label="Rendering performance">
      <div className="hud-heading">
        <span className="hud-indicator" />
        <span>Performance</span>
      </div>
      <dl className="hud-metrics">
        <div>
          <dt>FPS</dt>
          <dd>{fps}</dd>
        </div>
        <div>
          <dt>Rendered pages</dt>
          <dd>{renderedPages}</dd>
        </div>
        <div>
          <dt>Canvas memory</dt>
          <dd>{formatBytes(canvasMemoryBytes)}</dd>
        </div>
        <div>
          <dt>Active renders</dt>
          <dd>{activeRenders}</dd>
        </div>
      </dl>
    </aside>
  );
}
