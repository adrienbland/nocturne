import type { ContainerLinks } from "@nocturne/shared";

/** Names in the order to act on them: what is needed first when starting, last when stopping. */
export function bulkOrder(names: string[], links: ContainerLinks, action: "start" | "stop" | "restart"): string[] {
  const wanted = new Set(names);
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string) => {
    if (seen.has(n)) return; // also what ends a circle
    seen.add(n);
    for (const l of links[n] ?? []) visit(l.name);
    if (wanted.has(n)) out.push(n);
  };
  [...names].sort().forEach(visit);
  return action === "stop" ? out.reverse() : out;
}
