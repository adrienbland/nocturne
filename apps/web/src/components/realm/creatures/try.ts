/**
 * To see any act without waiting for it, in a dev build only:
 *   __realm.beast("arcana")   __realm.familiar("yawn")   __realm.visit("raven")   __realm.runes()
 */
type Try = (...a: never[]) => unknown;
declare global {
  interface Window {
    __realm?: Record<string, Try>;
  }
}
export function expose(name: string, fn: Try): () => void {
  if (!import.meta.env.DEV) return () => undefined;
  const all = (window.__realm ??= {});
  all[name] = fn;
  return () => void (all[name] === fn && delete all[name]);
}
