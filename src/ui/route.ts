/** Hash routing (GitHub Pages has no server-side fallback). Pure: the DOM wiring is in `router.ts`. */
export type Route = 'home' | 'prepare' | 'translation';

const known: readonly Route[] = ['home', 'prepare', 'translation'];

/** `#/prepare` -> `prepare`. Empty or unknown hashes fall back to `home`. */
export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  return (known as readonly string[]).includes(name) ? (name as Route) : 'home';
}

export function routeHash(route: Route): string {
  return route === 'home' ? '#/' : `#/${route}`;
}
