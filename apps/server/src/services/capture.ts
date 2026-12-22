import type { Agent } from "./agent.js";

/** A thought, a link, a photo's caption: one new note in the vault's capture folder. */

export const CAPTURE_DEFAULT = { root: "Obsidian", folder: "Captures" };
const pad = (n: number) => String(n).padStart(2, "0");

export function captureNote(text: string, now: Date, source: string, title?: string) {
  const body = text.trim();
  const url = /https?:\/\/\S+/.exec(body)?.[0] ?? null;
  const first = (title?.trim() || body.split("\n")[0]!).replace(/https?:\/\/(www\.)?/g, "");
  // What neither Windows, Nextcloud nor Obsidian's links accept in a name.
  const name = first.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim() || "Capture";
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}h${pad(now.getMinutes())}`;
  const lines = [
    "---",
    "type: capture",
    "projet: Captures",
    "statut: à trier",
    `date: ${day}`,
    `source: ${JSON.stringify(source)}`,
    ...(url ? [`url: ${JSON.stringify(url)}`] : []),
    "tags: [capture]",
    "aliases: []",
    "---",
    "",
    `# ${name}`,
    "",
    body,
    "",
    "Liens : [[Tableau de bord]] · [[Index Logs Dev]] · [[Captures]]",
    "",
  ];
  return { file: `${day} ${time} ${name}.md`, text: lines.join("\n") };
}

export async function capture(agent: Agent, o: { text: string; title?: string; source: string; root: string; folder: string }, now = new Date()) {
  const n = captureNote(o.text, now, o.source, o.title);
  const list = await agent.get<{ items: { name: string }[] }>("/fs/list", { root: o.root, path: o.folder }).catch(() => ({ items: [] }));
  const names = new Set(list.items.map((i) => i.name));
  let file = n.file;
  for (let i = 2; names.has(file); i++) file = n.file.replace(/\.md$/, ` (${i}).md`);
  const path = `${o.folder}/${file}`;
  await agent.post("/fs/write", { root: o.root, path, text: n.text });
  return { path, title: file.replace(/\.md$/, "") };
}
