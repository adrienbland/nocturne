/** A boss dying holds what would be staged over it: a level, a rank, wait for its last ember. */
let held = 0;
const after: (() => void)[] = [];

export function hold(): () => void {
  held++;
  let open = true;
  const release = () => {
    if (!open) return;
    open = false;
    clearTimeout(id);
    if (--held === 0) for (const f of after.splice(0)) f();
  };
  // Whatever happens to the scene, nothing waits for ever.
  const id = setTimeout(release, 6000);
  return release;
}
export const afterwards = (f: () => void) => (held ? void after.push(f) : f());
