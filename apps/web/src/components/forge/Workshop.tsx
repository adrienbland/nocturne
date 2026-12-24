import type { ForgeProjectDetail } from "@nocturne/shared";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { Logo } from "../Logo";
import { AdminBar } from "../server/admin";
import { StateDot } from "../server/kit";
import { SectionTitle } from "../ui";
import { Commands } from "./Commands";
import { Previews } from "./Previews";
import { Workspace } from "./Workspace";

/** Everything that starts something on the server: commands, previews, VS Code, and what is deployed. */
export function Workshop({ detail: d }: { detail: ForgeProjectDetail }) {
  const p = d.project;
  return (
    <>
      <AdminBar />
      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-14">
          <Commands detail={d} />
        </div>
        <div className="min-w-0 space-y-14">
          <Workspace name={p.name} />
          <Previews name={p.name} branches={d.branches} config={d.preview} dockerfiles={d.dockerfiles} />
          {p.containers.length > 0 && <Containers detail={d} />}
        </div>
      </div>
    </>
  );
}

function Containers({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  return (
    <section aria-labelledby="forge-containers">
      <SectionTitle>
        <span id="forge-containers">{t("forge.containerTitle")}</span>
      </SectionTitle>
      <ul>
        {d.project.containers.map((c) => (
          <li key={c.name} className="row">
            <Link href={`/server/containers?c=${encodeURIComponent(c.name)}`} className="flex min-h-11 items-center gap-3 py-2">
              <StateDot tone={c.state === "running" ? "on" : "bad"} />
              <Logo kind="app" name={c.name} hint={`${c.image} ${c.repo}`} size={24} />
              <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-200">{c.name}</span>
              <span className="shrink-0 text-[13px] text-ivory-500">{c.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
