import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { AdminGate, bytes } from "./admin";

const CodeEditor = lazy(() => import("../code/Editor").then((m) => ({ default: m.CodeEditor })));

/** Two panes: a folder of the server, a folder of this PC; files go across both ways. */

interface Item {
  name: string;
  dir: boolean;
  size: number;
  mtime: string;
}

type DirHandle = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
const canPickFolder = typeof window !== "undefined" && "showDirectoryPicker" in window;
const TEXT =
  /\.(txt|md|json|ya?ml|toml|ini|conf|cfg|env|sh|bash|ps1|py|js|mjs|cjs|ts|tsx|jsx|css|html?|xml|sql|csv|log|php|java|c|h|cpp|hpp|cs|go|rs|rb|dockerfile|service|timer)$|^(Dockerfile|Makefile|README|\.\w+rc)$/i;

export function FilesView() {
  return (
    <AdminGate>
      <Panes />
    </AdminGate>
  );
}

function Panes() {
  const t = useT();
  const qc = useQueryClient();
  const roots = useQuery({ queryKey: ["files", "roots"], queryFn: () => api<{ label: string }[]>("/api/files/roots") });
  const [root, setRoot] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ path: string; text: string; dirty: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!root && roots.data?.[0]) setRoot(roots.data[0].label);
  }, [roots.data, root]);
  const list = useQuery({
    queryKey: ["files", root, path],
    queryFn: () => api<{ items: Item[] }>(`/api/files/list?root=${encodeURIComponent(root!)}&path=${encodeURIComponent(path)}`),
    enabled: !!root,
  });
  const join = (name: string) => (path ? `${path}/${name}` : name);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["files", root, path] });
  const op = async (body: Record<string, string>) => {
    try {
      await api("/api/files", { body: { root, ...body } });
      refresh();
      return true;
    } catch (e) {
      toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
      return false;
    }
  };
  const [saving, setSaving] = useState(false);

  /* PC side */
  const [local, setLocal] = useState<DirHandle | null>(null);
  const [localStack, setLocalStack] = useState<DirHandle[]>([]);
  const [localItems, setLocalItems] = useState<{ name: string; dir: boolean; handle: FileSystemHandle }[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!local) return;
    void (async () => {
      const out: { name: string; dir: boolean; handle: FileSystemHandle }[] = [];
      for await (const h of local.values()) out.push({ name: h.name, dir: h.kind === "directory", handle: h });
      setLocalItems(out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    })();
  }, [local]);

  const upload = async (file: File) => {
    if (!root) return;
    setBusy(t("files.sending", { name: file.name }));
    try {
      let res = await fetch(`/api/files/upload?root=${encodeURIComponent(root)}&path=${encodeURIComponent(join(file.name))}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: file,
        credentials: "same-origin",
      });
      if (res.status === 409 && confirm(t("files.overwrite", { name: file.name })))
        res = await fetch(`/api/files/upload?root=${encodeURIComponent(root)}&path=${encodeURIComponent(join(file.name))}&overwrite=1`, {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: file,
          credentials: "same-origin",
        });
      if (!res.ok && res.status !== 409) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? res.statusText);
    } catch (e) {
      toast(String((e as Error).message), { tone: "err" });
    } finally {
      setBusy(null);
      refresh();
    }
  };
  const download = async (name: string) => {
    const url = `/api/files/download?root=${encodeURIComponent(root!)}&path=${encodeURIComponent(join(name))}`;
    if (!local) {
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      return;
    }
    setBusy(t("files.receiving", { name }));
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok || !res.body) throw new Error(res.statusText);
      const fh = await local.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await res.body.pipeTo(w);
      const out: typeof localItems = [];
      for await (const h of local.values()) out.push({ name: h.name, dir: h.kind === "directory", handle: h });
      setLocalItems(out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    } catch (e) {
      toast(String((e as Error).message), { tone: "err" });
    } finally {
      setBusy(null);
    }
  };
  const openText = async (name: string) => {
    try {
      const r = await api<{ text: string }>(`/api/files/read?root=${encodeURIComponent(root!)}&path=${encodeURIComponent(join(name))}`);
      setEditing({ path: join(name), text: r.text, dirty: false });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
    }
  };

  if (editing)
    return (
      <div className="flex h-[70vh] flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-950/60">
        <div className="flex items-center gap-2 border-b border-ink-800 px-3 py-2 text-sm">
          <span className="truncate text-ivory-200">
            {root}/{editing.path}
          </span>
          <button
            className="pill-red ml-auto h-8 px-3 text-xs"
            disabled={!editing.dirty || saving}
            onClick={async () => {
              setSaving(true);
              const { path: at, text } = editing;
              const ok = await op({ op: "write", path: at, text });
              setSaving(false);
              if (!ok) return;
              // What was typed meanwhile is still to be saved.
              setEditing((e) => (e?.path === at && e.text === text ? { ...e, dirty: false } : e));
              toast(t("files.saved"));
            }}
          >
            {t("files.save")}
          </button>
          <button className="pill-ghost h-8 px-3 text-xs" onClick={() => (!editing.dirty || confirm(t("files.leave"))) && setEditing(null)}>
            {t("common.close")}
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <Suspense fallback={null}>
            <CodeEditor
              path={editing.path}
              value={editing.text}
              onRun={() => undefined}
              onChange={(v) => setEditing((e) => (e ? { ...e, text: v, dirty: true } : e))}
            />
          </Suspense>
        </div>
      </div>
    );

  const crumbs = path ? path.split("/") : [];
  return (
    <>
      {busy && <p className="mb-2 text-sm text-ivory-400">{busy}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Server */}
        <section className="flex min-h-[460px] flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-900/40" aria-label={t("files.server")}>
          <header className="flex flex-wrap items-center gap-2 border-b border-ink-800 px-3 py-2">
            <select
              className="field h-8 w-auto py-0 text-sm"
              value={root ?? ""}
              onChange={(e) => (setRoot(e.target.value), setPath(""))}
              aria-label={t("files.root")}
            >
              {(roots.data ?? []).map((r) => (
                <option key={r.label}>{r.label}</option>
              ))}
            </select>
            <nav className="flex min-w-0 flex-1 flex-wrap items-center text-sm text-ivory-400">
              <button className="hover:text-ivory-100" onClick={() => setPath("")}>
                /
              </button>
              {crumbs.map((c, i) => (
                <button key={i} className="truncate hover:text-ivory-100" onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))}>
                  {c}/
                </button>
              ))}
            </nav>
            <button
              className="pill-ghost h-8 px-2 text-xs"
              onClick={async () => {
                const n = await askText({ title: t("files.newFolder"), value: "" });
                if (n?.trim()) void op({ op: "mkdir", path: join(n.trim()) });
              }}
            >
              + {t("files.folder")}
            </button>
          </header>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1 text-sm">
            {path && (
              <li>
                <button className="w-full px-3 py-1.5 text-left text-ivory-400 hover:bg-ink-800/60" onClick={() => setPath(crumbs.slice(0, -1).join("/"))}>
                  ..
                </button>
              </li>
            )}
            {(list.data?.items ?? []).map((it) => (
              <li
                key={it.name}
                className={`group flex flex-wrap items-center gap-x-2 px-3 hover:bg-ink-800/60 ${selected === it.name ? "bg-ink-800" : ""}`}
                onDoubleClick={() => !it.dir && (TEXT.test(it.name) ? void openText(it.name) : void download(it.name))}
              >
                {/* One press goes into a folder, or shows what can be done with a file */}
                <button
                  className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left"
                  aria-expanded={it.dir ? undefined : selected === it.name}
                  onClick={() => (it.dir ? (setPath(join(it.name)), setSelected(null)) : setSelected(it.name))}
                >
                  <Icon name={it.dir ? "folder" : "file"} className={`size-4 shrink-0 ${it.dir ? "text-ivory-400" : "text-ivory-600"}`} />
                  <span className="min-w-0 flex-1 truncate text-ivory-200">{it.name}</span>
                  <span className="num shrink-0 text-xs text-ivory-600">{it.dir ? "" : bytes(it.size)}</span>
                </button>
                <span className={`shrink-0 gap-1 group-focus-within:flex group-hover:flex [@media(hover:none)]:flex ${selected === it.name ? "flex" : "hidden"}`}>
                  {!it.dir && TEXT.test(it.name) && (
                    <button className="px-2 py-1 text-xs text-ivory-400 hover:text-ivory-100" onClick={() => void openText(it.name)}>
                      {t("files.edit")}
                    </button>
                  )}
                  {!it.dir && (
                    <button className="px-2 py-1 text-xs text-ivory-400 hover:text-ivory-100" onClick={() => void download(it.name)} title={t("files.toPc")} aria-label={t("files.toPc")}>
                      →
                    </button>
                  )}
                  <button
                    className="px-2 py-1 text-xs text-ivory-400 hover:text-ivory-100"
                    onClick={async () => {
                      const n = await askText({ title: t("files.rename"), value: it.name, selectStem: !it.dir });
                      if (n?.trim() && n !== it.name) void op({ op: "rename", path: join(it.name), to: join(n.trim()) });
                    }}
                  >
                    {t("files.renameShort")}
                  </button>
                  <button
                    className="px-2 py-1 text-xs text-crimson-300 hover:text-crimson-200"
                    aria-label={t("common.delete")}
                    onClick={() => confirm(t("files.deleteConfirm", { name: it.name })) && void op({ op: "delete", path: join(it.name) })}
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
            {list.isError && <li className="px-3 py-2 text-crimson-300">{(list.error as Error).message}</li>}
          </ul>
          <footer className="border-t border-ink-800 px-3 py-2 text-xs text-ivory-500">{t("files.serverHint")}</footer>
        </section>

        {/* This PC */}
        <section
          className="flex min-h-[460px] flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-900/40"
          aria-label={t("files.pc")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            for (const f of e.dataTransfer.files) void upload(f);
          }}
        >
          <header className="flex flex-wrap items-center gap-2 border-b border-ink-800 px-3 py-2">
            <span className="text-sm text-ivory-200">{t("files.pc")}</span>
            {local && <span className="truncate text-sm text-ivory-400">{[...localStack.map((h) => h.name), local.name].join("/")}</span>}
            <span className="ml-auto flex gap-1.5">
              {canPickFolder && (
                <button
                  className="pill-line h-8 px-3 text-xs"
                  onClick={async () => {
                    try {
                      const h = (await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({
                        mode: "readwrite",
                      })) as DirHandle;
                      setLocalStack([]);
                      setLocal(h);
                    } catch {
                      /* cancelled */
                    }
                  }}
                >
                  {t("files.pickFolder")}
                </button>
              )}
              <button className="pill-ghost h-8 px-3 text-xs" onClick={() => fileInput.current?.click()}>
                {t("files.sendFiles")}
              </button>
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => [...(e.target.files ?? [])].forEach((f) => void upload(f))} />
            </span>
          </header>
          {local ? (
            <ul className="min-h-0 flex-1 overflow-y-auto py-1 text-sm">
              {localStack.length > 0 && (
                <li>
                  <button
                    className="w-full px-3 py-1.5 text-left text-ivory-400 hover:bg-ink-800/60"
                    onClick={() => {
                      const up = localStack[localStack.length - 1]!;
                      setLocalStack(localStack.slice(0, -1));
                      setLocal(up);
                    }}
                  >
                    ..
                  </button>
                </li>
              )}
              {localItems.map((it) => (
                <li
                  key={it.name}
                  className="group flex items-center gap-2 px-3 py-1.5 hover:bg-ink-800/60"
                >
                  <Icon name={it.dir ? "folder" : "file"} className={`size-4 shrink-0 ${it.dir ? "text-ivory-400" : "text-ivory-600"}`} />
                  {it.dir ? (
                    <button className="min-h-8 min-w-0 flex-1 truncate text-left text-ivory-200" onClick={() => (setLocalStack([...localStack, local]), setLocal(it.handle as DirHandle))}>
                      {it.name}
                    </button>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-ivory-200">{it.name}</span>
                  )}
                  {!it.dir && (
                    <button
                      className="px-2 py-1 text-xs text-ivory-400 hover:text-ivory-100"
                      aria-label={t("files.toServer")}
                      title={t("files.toServer")}
                      onClick={async () => void upload(await (it.handle as FileSystemFileHandle).getFile())}
                    >
                      ←
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center text-sm text-ivory-500">
              <p className="max-w-[40ch]">{canPickFolder ? t("files.pcLead") : t("files.pcLeadNoPicker")}</p>
            </div>
          )}
          <footer className="border-t border-ink-800 px-3 py-2 text-xs text-ivory-500">{t("files.dropHint")}</footer>
        </section>
      </div>
    </>
  );
}
