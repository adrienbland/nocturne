import type { NetSnap } from "./sim/core";
import { Net } from "./sim/nn";

/** How much the decision would change if one sense went blank: the plainest way to ask a network why. */
export function influence(net: NetSnap): number[] {
  const n = new Net(net.sizes, net.weights);
  const nIn = net.sizes[0]!;
  const nOut = net.sizes.at(-1)!;
  const inputs = net.acts.slice(0, nIn);
  const run = () => {
    const o = n.forward();
    return n.acts.slice(o, o + nOut);
  };
  n.acts.set(inputs);
  const base = run();
  return Array.from(inputs, (v, i) => {
    if (v === 0) return 0;
    n.acts.set(inputs);
    n.acts[i] = 0;
    const out = run();
    return base.reduce((s, b, k) => s + (net.outputs[k]!.startsWith("memory") ? 0 : Math.abs(b - out[k]!)), 0);
  });
}
