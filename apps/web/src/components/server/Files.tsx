import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText, copyText, toast, type MenuEntry } from "../../lib/menu";
import { useMenu } from "../ContextMenu";
import { Segmented } from "../ui";
import { Tube } from "./engine/Cabinet";
import { Icon } from "../Icon";
import { AdminGate, bytes } from "./admin";
import { lng } from "./engine/lng";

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
  const [back, setBack] = useState(false);
  const [words, setWords] = useState("");
  const [sort, setSort] = useState<"name" | "size" | "mtime">("name");
  const [over, setOver] = useState(false);
  useEffect(() => setWords(""), [root, path]);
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
    setBack(false);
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
    setBack(true);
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
      <div className="e-chest h-[72vh]">
        <header className="text-sm">
          <span className="min-w-0 truncate font-mono text-[13px] text-ivory-100">
            {root}/{editing.path}
          </span>
          <button
            className="pill-red ml-auto"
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
          <button className="pill-ghost" onClick={() => (!editing.dirty || confirm(t("files.leave"))) && setEditing(null)}>
            {t("common.close")}
          </button>
        </header>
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
  const seek = words.trim().toLowerCase();
  const items = (list.data?.items ?? [])
    .filter((it) => it.name.toLowerCase().includes(seek))
    .sort((a, b) => Number(b.dir) - Number(a.dir) || (sort === "size" ? b.size - a.size : sort === "mtime" ? b.mtime.localeCompare(a.mtime) : 0) || a.name.localeCompare(b.name));
  const enter = (it: Item) => (it.dir ? (setPath(join(it.name)), setSelected(null)) : setSelected(selected === it.name ? null : it.name));
  const rename = async (it: Item) => {
    const n = await askText({ title: t("files.rename"), value: it.name, selectStem: !it.dir });
    if (n?.trim() && n !== it.name) void op({ op: "rename", path: join(it.name), to: join(n.trim()) });
  };
  const remove = (it: Item) => confirm(t("files.deleteConfirm", { name: it.name })) && void op({ op: "delete", path: join(it.name) });
  const acts = (it: Item): MenuEntry[] => [
    ...(it.dir ? [{ label: t("eng.file.enter"), icon: "folder" as const, run: () => enter(it) }] : []),
    ...(!it.dir && TEXT.test(it.name) ? [{ label: t("files.edit"), icon: "note" as const, run: () => void openText(it.name) }] : []),
    ...(!it.dir ? [{ label: t("files.toPc"), icon: "download" as const, run: () => void download(it.name) }] : []),
    { label: t("eng.file.path"), icon: "link", run: () => void copyText(`${root}/${join(it.name)}`, t("eng.file.copied")) },
    { label: t("files.renameShort"), icon: "settings", run: () => void rename(it) },
    { label: t("common.delete"), icon: "trash", danger: true, run: () => void remove(it) },
  ];
  return (
    <>
      <div className="e-chests">
        {/* Server */}
        <section className="e-chest" aria-label={t("files.server")}>
          <header className="night">
            <select className="field h-10 w-auto py-0 text-sm" value={root ?? ""} onChange={(e) => (setRoot(e.target.value), setPath(""))} aria-label={t("files.root")}>
              {(roots.data ?? []).map((r) => (
                <option key={r.label}>{r.label}</option>
              ))}
            </select>
            <nav className="flex min-w-0 flex-1 flex-wrap items-center text-sm text-ivory-200" aria-label={t("files.server")}>
              <button className="min-h-10 min-w-6 hover:text-ivory-50" onClick={() => setPath("")}>
                /
              </button>
              {crumbs.map((c, i) => (
                <button key={i} className="min-h-10 max-w-full truncate hover:text-ivory-50" onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))}>
                  {c}/
                </button>
              ))}
            </nav>
            <button
              className="pill-line"
              onClick={async () => {
                const n = await askText({ title: t("files.newFolder"), value: "" });
                if (n?.trim()) void op({ op: "mkdir", path: join(n.trim()) });
              }}
            >
              + {t("files.folder")}
            </button>
          </header>
          <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
            <input className="field h-10 min-w-0 flex-1 basis-40" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("eng.file.find")} aria-label={t("eng.file.find")} />
            <Segmented
              label={t("eng.file.sort")}
              value={sort}
              options={[
                ["name", t("eng.file.byName")],
                ["mtime", t("eng.file.byDate")],
                ["size", t("eng.file.bySize")],
              ]}
              onChange={setSort}
            />
          </div>
          <ul className="scrollbar-thin max-h-[60vh] min-h-0 flex-1 overflow-y-auto py-2 text-[15px]">
            {path && (
              <li className="e-file">
                <button className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-ivory-300" onClick={() => setPath(crumbs.slice(0, -1).join("/"))}>
                  <Icon name="back" className="size-4" /> {t("eng.file.up")}
                </button>
              </li>
            )}
            {items.map((it) => (
              <li key={it.name} className="e-file" data-picked={selected === it.name || undefined} onDoubleClick={() => !it.dir && (TEXT.test(it.name) ? void openText(it.name) : void download(it.name))}>
                {/* One press goes into a folder, or shows what can be done with a file */}
                <FileButton it={it} acts={acts} expanded={it.dir ? undefined : selected === it.name} onPress={() => enter(it)} />
                {selected === it.name && (
                  <span className="flex flex-wrap gap-2 px-4 pb-3 pl-12">
                    {TEXT.test(it.name) && (
                      <button className="pill-line" onClick={() => void openText(it.name)}>
                        {t("files.edit")}
                      </button>
                    )}
                    <button className="pill-line" onClick={() => void download(it.name)}>
                      <Icon name="download" className="size-4" /> {t("files.toPc")}
                    </button>
                    <button className="pill-ghost" onClick={() => void rename(it)}>
                      {t("files.renameShort")}
                    </button>
                    <button className="pill-ghost text-crimson-400" onClick={() => remove(it)}>
                      {t("common.delete")}
                    </button>
                  </span>
                )}
              </li>
            ))}
            {list.data && !items.length && <li className="px-4 py-3 text-ivory-300">{t(seek ? "tower.log.none" : "eng.file.empty")}</li>}
            {list.isError && <li className="px-4 py-3 text-crimson-400">{(list.error as Error).message}</li>}
          </ul>
          <footer className="border-t-2 border-[#0c0b0d] px-4 py-2.5 text-[13px] text-ivory-300">{t("files.serverHint")}</footer>
        </section>

        <Tube busy={!!busy} back={back} />

        {/* This PC */}
        <section
          className="e-chest"
          data-of="pc"
          data-over={over || undefined}
          aria-label={t("files.pc")}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            for (const f of e.dataTransfer.files) void upload(f);
          }}
        >
          <header className="night">
            <span className="title text-[17px] text-ivory-50">{t("files.pc")}</span>
            {local && <span className="min-w-0 truncate text-sm text-ivory-200">{[...localStack.map((h) => h.name), local.name].join("/")}</span>}
            <span className="ml-auto flex flex-wrap gap-2">
              {canPickFolder && (
                <button
                  className="pill-line"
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
              <button className="pill-line" onClick={() => fileInput.current?.click()}>
                {t("files.sendFiles")}
              </button>
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => [...(e.target.files ?? [])].forEach((f) => void upload(f))} />
            </span>
          </header>
          {local ? (
            <ul className="scrollbar-thin max-h-[60vh] min-h-0 flex-1 overflow-y-auto py-2 text-[15px]">
              {localStack.length > 0 && (
                <li className="e-file">
                  <button
                    className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-ivory-300"
                    onClick={() => {
                      const up = localStack[localStack.length - 1]!;
                      setLocalStack(localStack.slice(0, -1));
                      setLocal(up);
                    }}
                  >
                    <Icon name="back" className="size-4" /> {t("eng.file.up")}
                  </button>
                </li>
              )}
              {localItems.map((it) => (
                <li key={it.name} className="e-file flex items-center gap-3 px-4">
                  <Icon name={it.dir ? "folder" : "file"} className={`size-5 shrink-0 ${it.dir ? "text-ember-400" : "text-ivory-300"}`} />
                  {it.dir ? (
                    <button className="min-h-11 min-w-0 flex-1 truncate text-left text-ivory-100" onClick={() => (setLocalStack([...localStack, local]), setLocal(it.handle as DirHandle))}>
                      {it.name}
                    </button>
                  ) : (
                    <span className="min-w-0 flex-1 truncate leading-[2.75rem] text-ivory-100">{it.name}</span>
                  )}
                  {!it.dir && (
                    <button className="link min-h-10 text-[13px]" onClick={async () => void upload(await (it.handle as FileSystemFileHandle).getFile())}>
                      {t("files.toServer")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <button className="grid flex-1 place-items-center p-6 text-center text-[15px] leading-relaxed text-ivory-200" onClick={() => fileInput.current?.click()}>
              <span className="max-w-[40ch]">{canPickFolder ? t("files.pcLead") : t("files.pcLeadNoPicker")}</span>
            </button>
          )}
          <footer className="border-t-2 border-[#0c0b0d] px-4 py-2.5 text-[13px] text-ivory-300" role="status">
            {busy ? <b className="text-ivory-50">{busy}</b> : t("files.dropHint")}
          </footer>
        </section>
      </div>
    </>
  );
}

function FileButton({ it, acts, expanded, onPress }: { it: Item; acts: (it: Item) => MenuEntry[]; expanded?: boolean; onPress: () => void }) {
  const day = new Date(it.mtime);
  return (
    <button className="flex min-h-11 w-full min-w-0 items-center gap-3 px-4 text-left" aria-expanded={expanded} onClick={onPress} {...useMenu(() => acts(it), it.name)}>
      <Icon name={it.dir ? "folder" : "file"} className={`size-5 shrink-0 ${it.dir ? "text-ember-400" : "text-ivory-300"}`} />
      <span className={`min-w-0 flex-1 truncate ${it.dir ? "font-medium text-ivory-50" : "text-ivory-100"}`}>{it.name}</span>
      {!Number.isNaN(day.getTime()) && <span className="num shrink-0 text-[13px] text-ivory-400 max-sm:hidden">{day.toLocaleDateString(lng(), { day: "numeric", month: "short" })}</span>}
      <span className="num w-16 shrink-0 text-right text-[13px] text-ivory-300">{it.dir ? "" : bytes(it.size)}</span>
    </button>
  );
}
