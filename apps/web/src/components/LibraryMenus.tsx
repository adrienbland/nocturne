import type { InboxItem, LibraryFileKind, LibraryOverview } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useT, type MessageKey } from "../i18n";
import { ApiError } from "../lib/api";
import { askText, copyText, toast, type MenuEntry } from "../lib/menu";
import { fileUrl, libraryActions as lib, parseUnitId, useLibrary } from "../lib/queries";
import type { ViewerTarget } from "./Viewer";

const KINDS: LibraryFileKind[] = ["subject", "aller", "return", "workshop", "past_exam", "slides", "document", "notebook", "code", "image", "data", "archive", "other"];

/**
 * Everything one can do to a course file, an inbox item or a unit, shared by the right-click menus,
 * the "⋯" buttons and drag and drop: each action refreshes the library and says what happened,
 * with "Annuler" when it can be undone.
 */
export function useLibraryOps() {
  const t = useT();
  const qc = useQueryClient();
  const overview = useLibrary().data;
  const [, navigate] = useLocation();
  const refresh = () => qc.invalidateQueries({ queryKey: ["library"] });
  const fail = (e: unknown) => toast(e instanceof ApiError && e.status !== 0 ? e.message : t("common.error"), { tone: "err" });

  const unitName = (unitId: string) => {
    for (const g of overview?.groups ?? [])
      for (const u of g.units)
        if (u.id === unitId) return u.number === null ? `${g.label || t("courses.other")} · ${t("courses.general")}` : `${u.label}${u.title ? ` — ${u.title}` : ""}`;
    return unitId;
  };

  /** "Déplacer vers…": one sub-menu per block, then its units. */
  const unitPicker = (current: string | null, pick: (unitId: string) => void): MenuEntry[] =>
    (overview?.groups ?? []).map((g) => ({
      label: g.number !== null ? `${g.label}${g.title ? ` — ${g.title}` : ""}` : t("courses.other"),
      children: g.units.map((u) => ({
        label: u.number === null ? t("courses.general") : `${u.label}${u.title ? ` — ${u.title}` : ""}`,
        checked: u.id === current ? true : undefined,
        disabled: u.id === current,
        run: () => pick(u.id),
      })),
    }));

  const move = async (path: string, unitId: string) => {
    try {
      const res = await lib.move(path, unitId);
      await refresh();
      toast(t("ops.moved", { unit: unitName(unitId) }), { action: { label: t("ops.open"), run: () => navigate(`/courses/${unitId}`) } });
      return res.path;
    } catch (e) {
      fail(e);
    }
  };

  const rename = async (path: string, name: string) => {
    const next = await askText({ title: t("ops.rename"), value: name, selectStem: true });
    if (!next || next === name) return;
    try {
      const res = await lib.rename(path, next);
      await refresh();
      toast(t("ops.renamed"), { action: { label: t("ops.undo"), run: () => void lib.rename(res.path, name).then(refresh, fail) } });
    } catch (e) {
      fail(e);
    }
  };

  const trash = async (path: string, name: string) => {
    try {
      const res = await lib.trash(path);
      await refresh();
      toast(t("ops.trashed", { name }), { action: { label: t("ops.undo"), run: () => void lib.restore(res).then(refresh, fail) } });
    } catch (e) {
      fail(e);
    }
  };

  const setKind = async (path: string, kind: LibraryFileKind) => {
    try {
      await lib.setKind(path, kind);
      await refresh();
    } catch (e) {
      fail(e);
    }
  };

  const fileInbox = async (item: Pick<InboxItem, "id" | "name">, unitId: string, kind?: LibraryFileKind) => {
    try {
      const res = await lib.fileInbox(item.id, { ...parseUnitId(unitId), ...(kind ? { kind } : {}) });
      await refresh();
      toast(t("ops.filed", { name: item.name, unit: unitName(unitId) }), {
        action: { label: t("ops.undo"), run: () => void lib.trash(res.path).then(refresh, fail) },
      });
    } catch (e) {
      fail(e);
    }
  };

  const deleteInbox = async (item: Pick<InboxItem, "id" | "name">) => {
    try {
      await lib.deleteInbox(item.id);
      await refresh();
      toast(t("ops.removed", { name: item.name }));
    } catch (e) {
      fail(e);
    }
  };

  const addLink = async (unitId: string, url: string, label?: string) => {
    try {
      await lib.addLink(unitId, url, label);
      await refresh();
      toast(t("ops.linkAdded", { unit: unitName(unitId) }));
    } catch (e) {
      fail(e);
    }
  };

  /** Right-click menu of a file in a unit (course files can be changed; vault notes are read-only). */
  const fileMenu = (target: ViewerTarget, unitId: string, onOpen?: () => void, vault?: string | null): MenuEntry[] => {
    const editable = target.root === "courses";
    const openUrl = target.preview === "office" ? fileUrl(target.root, target.path, { preview: true }) : fileUrl(target.root, target.path);
    return [
      onOpen && { label: t("courses.open"), icon: "file", hint: "Entrée", run: onOpen },
      { label: t("ops.openTab"), icon: "external", run: () => window.open(openUrl, "_blank", "noopener") },
      target.root === "vault" &&
        vault && {
          label: t("courses.openObsidian"),
          icon: "note",
          run: () => (location.href = `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(target.path.replace(/\.md$/, ""))}`),
        },
      { label: t("courses.download"), icon: "download", run: () => (location.href = fileUrl(target.root, target.path, { download: true })) },
      "sep",
      editable && { label: t("ops.moveTo"), icon: "courses", children: unitPicker(unitId, (to) => void move(target.path, to)) },
      editable && { label: t("ops.rename"), icon: "note", hint: "F2", run: () => void rename(target.path, target.name) },
      editable &&
        target.kind && {
          label: t("ops.kind"),
          icon: "file",
          children: KINDS.map((k) => ({ label: t(`courses.kind.${k}` as MessageKey), checked: k === target.kind, run: () => void setKind(target.path, k) })),
        },
      "sep",
      { label: t("ops.copyName"), run: () => void copyText(target.name, t("ops.copied")) },
      { label: t("ops.copyPath"), run: () => void copyText(target.path, t("ops.copied")) },
      { label: t("ops.copyLink"), icon: "link", run: () => void copyText(`${location.origin}/courses/${unitId}?f=${encodeURIComponent(`${target.root}:${target.path}`)}`, t("ops.copied")) },
      editable && "sep",
      editable && { label: t("ops.trash"), icon: "trash", hint: "Suppr", danger: true, run: () => void trash(target.path, target.name) },
    ];
  };

  /** Right-click menu of an inbox card. */
  const inboxMenu = (item: InboxItem, onPreview?: () => void): MenuEntry[] => {
    const s = item.suggestion;
    const sugId = s && s.unitId && overview?.groups.some((g) => g.units.some((u) => u.id === s.unitId)) ? s.unitId : null;
    return [
      sugId && { label: t("ops.fileSuggested", { unit: unitName(sugId) }), icon: "courses", run: () => void fileInbox(item, sugId) },
      { label: t("ops.fileTo"), icon: "courses", children: unitPicker(null, (to) => void fileInbox(item, to)) },
      onPreview && { label: t("courses.open"), icon: "file", run: onPreview },
      { label: t("courses.download"), icon: "download", run: () => (location.href = fileUrl("inbox", `${item.id}/${item.name}`, { download: true })) },
      { label: t("ops.copyName"), run: () => void copyText(item.name, t("ops.copied")) },
      "sep",
      { label: t("common.delete"), icon: "trash", danger: true, run: () => void deleteInbox(item) },
    ];
  };

  /** Right-click menu of a unit row. */
  const unitMenu = (unitId: string, label: string, upload: () => void): MenuEntry[] => [
    { label: t("ops.openUnit"), icon: "courses", run: () => navigate(`/courses/${unitId}`) },
    { label: t("ops.addHere"), icon: "download", run: upload },
    { label: t("ops.downloadZip"), icon: "download", run: () => (location.href = `/api/library/units/${unitId}/zip`) },
    "sep",
    { label: t("ops.copyName"), run: () => void copyText(label, t("ops.copied")) },
    { label: t("ops.copyLink"), icon: "link", run: () => void copyText(`${location.origin}/courses/${unitId}`, t("ops.copied")) },
  ];

  return { move, rename, trash, setKind, fileInbox, deleteInbox, addLink, fileMenu, inboxMenu, unitMenu, unitName, overview: overview as LibraryOverview | undefined };
}

/** Opens a file picker and resolves with the chosen files (for "Ajouter ici" in a menu). */
export function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}
