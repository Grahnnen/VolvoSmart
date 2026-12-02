import { useEffect, useState } from 'react';
import type { IconName } from '../components/Icon';

/**
 * Hash-based routing (#/climate). Works on GitHub Pages without
 * server rewrites and needs no router dependency.
 */
export const routes = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'climate', label: 'Climate', icon: 'flame' },
  { id: 'vehicle', label: 'Vehicle', icon: 'car' },
  { id: 'devices', label: 'Devices', icon: 'devices' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export type RouteId = (typeof routes)[number]['id'];

function parse(hash: string): RouteId {
  const id = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return (routes.find((r) => r.id === id)?.id ?? 'home') as RouteId;
}

export function useHashRoute(): RouteId {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
