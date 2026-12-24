import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const Awake = createContext(true);
/** False while the part of the page it is in cannot be seen: figures then wait. */
export const useAwake = () => useContext(Awake);

/** A part of the page whose figures are refreshed only while it is on the screen. */
export function Seen({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(!!e?.isIntersecting), { rootMargin: "120px" });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={className}>
      <Awake.Provider value={on}>{children}</Awake.Provider>
    </div>
  );
}
