import { DEMO } from "../demo";

/** Current route, e.g. "/" or "/p/abc". The demo keeps it in the hash: a static host has no page at /p/abc. */
export function currentPath(): string {
  return DEMO ? window.location.hash.slice(1) || "/" : window.location.pathname;
}

export function pushPath(path: string): void {
  if (path !== currentPath()) window.history.pushState({}, "", DEMO ? `#${path}` : path);
}
