import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Respeita "reduzir movimento" do sistema/navegador.
 * Quando ativo, os componentes devem aplicar o estado final sem animar.
 */
export function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    const apply = (value: boolean) => {
      if (alive) setReduced(value);
    };

    try {
      AccessibilityInfo.isReduceMotionEnabled?.()
        .then(apply)
        .catch(() => {});
      const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', apply);
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        apply(media.matches);
        const listener = (event: MediaQueryListEvent) => apply(event.matches);
        media.addEventListener?.('change', listener);
        return () => {
          alive = false;
          sub?.remove?.();
          media.removeEventListener?.('change', listener);
        };
      }
      return () => {
        alive = false;
        sub?.remove?.();
      };
    } catch {
      return () => {
        alive = false;
      };
    }
  }, []);

  return reduced;
}
