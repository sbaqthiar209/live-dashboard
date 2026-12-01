import { useCallback, useSyncExternalStore } from 'react';
import { applyTheme, type Theme } from '../utils/theme.ts';

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

const read = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, read);
  const toggle = useCallback(() => applyTheme(read() === 'dark' ? 'light' : 'dark', true), []);
  return { theme, toggle };
}
