import { lazy, Suspense, useState, type ComponentType } from "react";
import { Skeleton } from "./ui";

export type Openable = ComponentType & { load: () => Promise<unknown> };

/**
 * A page whose code comes on demand. Once it is here (lib/ahead.ts asks for it early) it is drawn at
 * once, with no empty frame in between: `lazy` alone would show its fallback each first time.
 */
export function openable<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K, fallback = <Skeleton className="h-72" />): Openable {
  let here: ComponentType | undefined;
  const get = () => load().then((m) => ({ default: (here = m[name]) as ComponentType }));
  const Later = lazy(get);
  const Page = () => {
    // Chosen once: the page is not mounted again when its code arrives.
    const [Now] = useState(() => here);
    return Now ? (
      <Now />
    ) : (
      <Suspense fallback={fallback}>
        <Later />
      </Suspense>
    );
  };
  return Object.assign(Page, { load: get });
}
