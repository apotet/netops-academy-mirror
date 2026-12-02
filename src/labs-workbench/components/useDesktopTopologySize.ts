import { useState, useSyncExternalStore } from 'react';

type TopologySize = 'compact' | 'standard';

const desktopQuery = '(min-width: 1024px)';
const storageKey = 'netops-labs-desktop-topology-size';

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useTopologyDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
}

export function useDesktopTopologySize() {
  const [size, setSize] = useState<TopologySize>(() => {
    try {
      return localStorage.getItem(storageKey) === 'standard' ? 'standard' : 'compact';
    } catch {
      return 'compact';
    }
  });

  function changeSize(next: TopologySize) {
    setSize(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Keep the in-session layout when storage is unavailable.
    }
  }

  return { size, changeSize };
}

export type DesktopTopologySize = ReturnType<typeof useDesktopTopologySize>;
