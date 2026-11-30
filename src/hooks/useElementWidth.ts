import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

export function useElementWidth<T extends HTMLElement>(
  elementRef: RefObject<T | null>,
  roundDown = false,
): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = elementRef.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        const nextWidth = entry.contentRect.width;

        setWidth(roundDown ? Math.floor(nextWidth) : nextWidth);
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [elementRef, roundDown]);

  return width;
}
