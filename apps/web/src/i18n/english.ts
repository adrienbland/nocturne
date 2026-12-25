import { gather } from "./index";

export const en = gather(import.meta.glob(["./en.ts", "./modules/*.ts", "!./modules/simulations.ts"], { eager: true, import: "en", query: "?en" }));
