import type { MutableRefObject } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import type { Engine } from "./engine";
import { calls, facts, shut } from "./facts";
import { RoomGlyph } from "./glyphs";
import { skyOf } from "./season";
import type { Citadel } from "./state";
import { ROOMS, type RoomId } from "./world";

/** The same citadel without the drawing: every room, its state, and two ways in. */
export function Rooms({ citadel, engine, onGo }: { citadel: Citadel; engine: MutableRefObject<Engine | null>; onGo: ((id: RoomId) => void) | null }) {
  const t = useT();
  const sky = engine.current?.sky ?? skyOf(new Date());
  return (
    <section aria-labelledby="sanct-rooms">
      <h2 id="sanct-rooms" className="title text-[19px]">
        {t("sanctuary.rooms")}
      </h2>
      <ul className="mt-3 grid gap-x-12 lg:grid-cols-2">
        {ROOMS.map((r) => {
          const off = shut(citadel, r.id);
          const name = t(`sanctuary.room.${r.id}`);
          const list = facts(citadel, r.id, sky, t);
          return (
            <li key={r.id} className="row flex items-center gap-3 py-3 sm:gap-4">
              <span className={`relative shrink-0 ${off ? "text-ivory-600" : "text-ivory-300"}`}>
                <RoomGlyph id={r.id} className="size-7" />
                {calls(citadel, r.id) && <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-crimson-500" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className={`text-[15px] font-semibold ${off ? "text-ivory-300" : "text-ivory-50"}`}>{name}</h3>
                <p className="mt-0.5 text-[13.5px] leading-snug text-ivory-400">
                  {off
                    ? list[0]
                    : list.map((f, i) => (
                        <span key={f} className="mr-3 inline-block last:mr-0">
                          {f}
                          <span className="sr-only">{i < list.length - 1 ? ", " : ""}</span>
                        </span>
                      ))}
                </p>
              </div>
              <div className="flex shrink-0 max-sm:flex-col">
                {onGo && (
                  <button className="pill-ghost h-10 px-3 text-sm" onClick={() => onGo(r.id)} aria-label={`${t("sanctuary.go")} : ${name}`}>
                    {t("sanctuary.go")}
                  </button>
                )}
                <Link href={r.path} className="pill-ghost h-10 px-3 text-sm" aria-label={`${t("sanctuary.open")} : ${name}`}>
                  {t("sanctuary.open")}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
