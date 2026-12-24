import { useMemo } from "react";
import { useT } from "../../../i18n";
import { Skeleton } from "../../ui";
import { useTree, type Source } from "./api";
import { Drawing } from "./Drawing";
import { sizeOf } from "./look";
import { build } from "./model";

/** The top of the tree, beside the work in progress: a commit opens in the whole one. */
const ROWS = 18;
export function Recent({ source, dirty, onOpen }: { source: Source; dirty: number; onOpen: (hash: string) => void }) {
  const t = useT();
  const { data } = useTree(source, { order: "date", path: "" });
  const model = useMemo(() => data && build({ ...data, commits: data.commits.slice(0, ROWS) }, { branch: null, author: null, remotes: true, line: false }, dirty), [data, dirty]);
  if (!data || !model) return <Skeleton className="h-72" />;
  const thumb = matchMedia("(pointer: coarse)").matches;
  return (
    <section>
      <header className="mb-1 flex items-center justify-between border-b border-ink-700/80 pb-2 text-sm">
        <span className="font-semibold text-ivory-100">{t("tree.recent")}</span>
        <button className="link -my-2 min-h-10" onClick={() => onOpen("")}>
          {t("tree.all")}
        </button>
      </header>
      <Drawing
        data={data}
        model={model}
        size={sizeOf(true, thumb)}
        thumb={thumb}
        over={0}
        selected={null}
        onSelect={(h) => h && h !== "*" && onOpen(h)}
        found={null}
        words={[]}
        lanes={null}
        onLanes={() => undefined}
        menu={() => []}
        onEnd={() => undefined}
        ruler={false}
        tight
        label={t("tree.recent")}
      />
    </section>
  );
}
