import { useSyncExternalStore } from "react";

/** A value that changes with every key: only what shows it is drawn again, not the whole page. */
export class Signal<T> {
  private readers = new Set<() => void>();
  constructor(private value: T) {}
  get = () => this.value;
  set = (v: T) => {
    if (Object.is(v, this.value)) return;
    this.value = v;
    this.readers.forEach((r) => r());
  };
  subscribe = (r: () => void) => {
    this.readers.add(r);
    return () => void this.readers.delete(r);
  };
}
export const useSignal = <T,>(s: Signal<T>) => useSyncExternalStore(s.subscribe, s.get);
