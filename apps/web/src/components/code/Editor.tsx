import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { HighlightStyle, StreamLanguage, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";

/** CodeMirror, in Nocturne's ink: one view per open file, its state kept by the caller's key. */

const theme = EditorView.theme(
  {
    "&": { backgroundColor: "transparent", color: "#efe9dc", height: "100%", fontSize: "14px" },
    ".cm-content": { fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace", caretColor: "#e5484d", padding: "12px 0" },
    ".cm-scroller": { lineHeight: "1.65" },
    ".cm-gutters": { backgroundColor: "transparent", color: "#5d5866", border: "none", paddingLeft: "8px" },
    ".cm-activeLine": { backgroundColor: "rgba(239,233,220,0.035)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#bdb6a8" },
    "&.cm-focused .cm-cursor": { borderLeftColor: "#e5484d", borderLeftWidth: "2px" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "rgba(229,72,77,0.28) !important" },
    ".cm-matchingBracket": { backgroundColor: "rgba(239,233,220,0.12)", outline: "none" },
    ".cm-selectionMatch": { backgroundColor: "rgba(239,233,220,0.08)" },
    "&.cm-focused": { outline: "none" },
    ".cm-panels": { backgroundColor: "#15131a", color: "#efe9dc" },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.moduleKeyword], color: "#e5484d" },
  { tag: [tags.string, tags.special(tags.string)], color: "#c9b27c" },
  { tag: [tags.number, tags.bool, tags.null], color: "#d79a6b" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "#6f6a78", fontStyle: "italic" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "#9fc3a6" },
  { tag: [tags.definition(tags.variableName), tags.className, tags.typeName], color: "#f2ead9", fontWeight: "600" },
  { tag: [tags.variableName, tags.special(tags.variableName)], color: "#e6ddcb" },
  { tag: [tags.propertyName, tags.attributeName], color: "#b8c6d9" },
  { tag: [tags.operator, tags.punctuation], color: "#9d97a3" },
]);

export function languageFor(path: string): Extension {
  const e = path.split(".").pop()?.toLowerCase() ?? "";
  if (e === "py") return python();
  if (["js", "mjs", "cjs", "json"].includes(e)) return javascript();
  if (["ts", "tsx"].includes(e)) return javascript({ typescript: true });
  if (["sh", "bash"].includes(e)) return StreamLanguage.define(shell);
  if (["ps1", "psm1", "psd1"].includes(e)) return StreamLanguage.define(powerShell);
  if (["yaml", "yml"].includes(e)) return StreamLanguage.define(yaml);
  if (e === "env") return StreamLanguage.define(properties);
  return [];
}

export function CodeEditor({ path, value, onChange, onRun, onSave }: { path: string; value: string; onChange: (v: string) => void; onRun: () => void; onSave?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cb = useRef({ onChange, onRun, onSave });
  cb.current = { onChange, onRun, onSave };

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          indentUnit.of(/\.ya?ml$/.test(path) ? "  " : "    "),
          EditorState.tabSize.of(4),
          keymap.of([
            { key: "Mod-Enter", run: () => (cb.current.onRun(), true), preventDefault: true },
            { key: "Mod-s", run: () => (cb.current.onSave?.(), true), preventDefault: true },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          languageFor(path),
          theme,
          syntaxHighlighting(highlight),
          EditorView.lineWrapping,
          EditorView.updateListener.of((u) => u.docChanged && cb.current.onChange(u.state.doc.toString())),
          EditorView.contentAttributes.of({ "aria-label": path }),
        ],
      }),
    });
    view.current = v;
    v.focus();
    return () => v.destroy();
    // One view per file: the caller keys this component by path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className="h-full min-h-0 overflow-hidden [&_.cm-editor]:h-full" />;
}
