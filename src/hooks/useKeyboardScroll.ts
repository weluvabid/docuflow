import { useEffect } from 'react';
import type { RefObject } from 'react';

export function useKeyboardScroll(
  elementRef: RefObject<HTMLElement | null>,
  onHome?: () => void,
  onEnd?: () => void,
): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const element = elementRef.current;

      if (
        !element ||
        document.activeElement !== element ||
        (event.key !== 'Home' && event.key !== 'End')
      ) {
        return;
      }

      event.preventDefault();

      const navigate = event.key === 'Home' ? onHome : onEnd;

      if (navigate) {
        navigate();
      } else {
        element.scrollTo({
          top: event.key === 'Home' ? 0 : element.scrollHeight - element.clientHeight,
          behavior: 'auto',
        });
      }
    };

    // Capture at document level for consistent Home/End handling across engines.
    document.addEventListener('keydown', handleKeyDown, true);

    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [elementRef, onEnd, onHome]);
}
