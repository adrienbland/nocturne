import { useRef, useState } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { linkClass, send, useBudgetAction, useReceipts } from "./data";
import { base64 } from "./Import";

const MAX = 4_000_000;
/** A photo from a phone is far bigger than a receipt needs to be read. */
async function lighter(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || f.size < 600_000) return f;
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    [c.width, c.height] = [Math.round(img.width * k), Math.round(img.height * k)];
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
    return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f; // The server says what it does not read.
  }
}
export const sendReceipt = async (op: string, f: File) => send("POST", `/operations/${op}/receipts`, { name: f.name.slice(0, 200), content: await base64(await lighter(f)) });

/** Receipts of an operation; for a new one, `pending` holds the files until it exists. */
export function Receipts({ op, pending, onPending }: { op?: string; pending: File[]; onPending: (f: File[]) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const list = useReceipts(op).data ?? [];
  const [ask, setAsk] = useState<string | null>(null);
  const add = useBudgetAction(async (files: File[]) => {
    for (const f of files) await sendReceipt(op!, f);
  });
  const del = useBudgetAction((id: string) => send("DELETE", `/receipts/${id}`));
  const take = (files: File[]) => {
    const ok = files.filter((f) => f.type.startsWith("image/") || f.size <= MAX);
    if (ok.length < files.length) toast(t("budget.receiptTooBig"), { tone: "err" });
    if (!ok.length) return;
    if (op) add.mutate(ok);
    else onPending([...pending, ...ok].slice(0, 5));
  };
  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-ivory-200">{t("budget.receipts")}</p>
        <button type="button" className={linkClass} onClick={() => input.current?.click()} disabled={add.isPending || list.length + pending.length >= 5}>
          {t(add.isPending ? "budget.receiptSending" : "budget.addReceipt")}
        </button>
        <input ref={input} type="file" multiple accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => (take([...(e.target.files ?? [])]), (e.target.value = ""))} />
      </div>
      <ul>
        {list.map((r) => (
          <li key={r.id} className="row flex items-center gap-3 py-1.5 text-[15px]">
            <a className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-ivory-200 hover:text-ivory-50" href={`/api/budget/receipts/${r.id}`} target="_blank" rel="noreferrer">
              {r.mime.startsWith("image/") ? <img src={`/api/budget/receipts/${r.id}`} alt="" className="size-10 rounded-[3px] object-cover" /> : <Icon name="file" className="size-5 shrink-0 text-ivory-400" />}
              <span className="truncate">{r.name}</span>
            </a>
            <button type="button" className={ask === r.id ? "pill-red" : "pill-ghost size-10 px-0 text-ivory-500"} onClick={() => (ask === r.id ? del.mutate(r.id) : setAsk(r.id))} onBlur={() => setAsk(null)} aria-label={ask === r.id ? undefined : t("budget.removeShared", { name: r.name })}>
              {ask === r.id ? t("budget.removeSure") : <Icon name="trash" className="size-4" />}
            </button>
          </li>
        ))}
        {pending.map((f, i) => (
          <li key={`${f.name}${i}`} className="row flex items-center gap-3 py-1.5 text-[15px] text-ivory-300">
            <Icon name="file" className="size-5 shrink-0 text-ivory-400" />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <button type="button" className="pill-ghost size-10 px-0 text-ivory-500" onClick={() => onPending(pending.filter((_, k) => k !== i))} aria-label={t("budget.removeShared", { name: f.name })}>
              <Icon name="trash" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
