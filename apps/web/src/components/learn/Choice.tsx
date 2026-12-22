import type { ComponentProps } from "react";
import { Segmented } from "../ui";

/** The shared Segmented, each choice as wide as its own words: "JavaScript" beside "C#". */
export function Choice<T extends string | number>({ className = "", ...p }: ComponentProps<typeof Segmented<T>>) {
  return <Segmented {...p} className={`[&>button]:flex-auto ${className}`} />;
}
