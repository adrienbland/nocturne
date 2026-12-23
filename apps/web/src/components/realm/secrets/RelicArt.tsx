import { memo, useId, useMemo } from "react";
import { ART } from "./art";
import { cut, etch, slab } from "./art/kit";

/** A relic drawn: "solid" once found, "etched" before, "slab" for its thickness when it turns. */
export const RelicArt = memo(function RelicArt({ id, as = "solid", className = "" }: { id: string; as?: "solid" | "etched" | "slab"; className?: string }) {
  const uid = `r${useId().replace(/\W/g, "")}`;
  const html = useMemo(() => {
    const pieces = ART[id] ?? [];
    return as === "solid" ? cut(pieces, uid) : as === "etched" ? etch(pieces) : slab(pieces);
  }, [id, as, uid]);
  return <svg viewBox="-4 -6 128 128" className={`rl ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
});
