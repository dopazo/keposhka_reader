import { parseRoute, routeHash, type Route } from './route';

/** A screen renders into `root` and may return a cleanup function (listeners, object URLs). */
export type Screen = (root: HTMLElement) => void | (() => void);

export function navigate(route: Route): void {
  location.hash = routeHash(route);
}

/** Mounts the screen for the current hash and swaps it on every `hashchange`. */
export function startRouter(root: HTMLElement, screens: Record<Route, Screen>): void {
  let cleanup: void | (() => void);
  const render = () => {
    if (typeof cleanup === 'function') cleanup();
    root.replaceChildren();
    cleanup = screens[parseRoute(location.hash)](root);
  };
  window.addEventListener('hashchange', render);
  render();
}
