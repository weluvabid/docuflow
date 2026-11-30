import { useEffect, useLayoutEffect, useState } from 'react';
import { RenderScheduler } from '../engine/scheduling/RenderScheduler';
import type { SchedulerSnapshot } from '../engine/scheduling/RenderScheduler';

export function useRenderScheduler(
  onMetrics: (snapshot: SchedulerSnapshot) => void,
  onError: (error: Error) => void,
  concurrency = 3,
): RenderScheduler {
  const [scheduler] = useState(() => new RenderScheduler(concurrency, onMetrics, onError));

  useLayoutEffect(() => {
    scheduler.setCallbacks(onMetrics, onError);
  }, [scheduler, onMetrics, onError]);

  useEffect(() => {
    scheduler.activate();

    return () => scheduler.dispose();
  }, [scheduler]);

  return scheduler;
}
