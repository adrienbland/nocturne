import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";
import { toVariables } from "./src/lib/palette.js";

/** After Tailwind: every colour of the charter written by hand becomes its variable, and follows the theme. */
const themed = {
  postcssPlugin: "nocturne-themes",
  OnceExit(root) {
    root.walkDecls((d) => {
      // Masks are made of black, not of colour.
      if (!/mask/.test(d.prop)) d.value = toVariables(d.value);
    });
  },
};

export default { plugins: [tailwindcss, themed, autoprefixer] };
