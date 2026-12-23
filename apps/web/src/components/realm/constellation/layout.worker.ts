import { settle, type LayoutInput } from "./layout";

self.onmessage = (e: MessageEvent<LayoutInput>) => {
  const began = performance.now();
  const { x, y } = settle(e.data);
  (self as unknown as Worker).postMessage({ x, y, ms: performance.now() - began }, [x.buffer, y.buffer]);
};
