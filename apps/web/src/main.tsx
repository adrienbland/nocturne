import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { readLanguage } from "./i18n";
import { keepFormatters } from "./lib/intl";
import { openOutside } from "./lib/outside";
import { getPrefs } from "./lib/prefs";

keepFormatters();
openOutside();

const open = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
if (getPrefs().lang === "fr") open();
else void readLanguage().then(open, open);
