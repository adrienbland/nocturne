import type { BudgetAccount } from "@nocturne/shared";
import { useState, type DragEvent } from "react";
import { useT } from "../../../i18n";
import { MenuButton } from "../../ContextMenu";
import { euro, fmtDay } from "../data";
import { Chest, Purse } from "./pieces";

/** The four steps of a first budget, each its object: a door, a slot, a ring of chain, a chest. */
export const Stage = ({ step }: { step: "accounts" | "operations" | "check" | "plan" }) =>
  step === "accounts" ? (
    <Safe kind="current" />
  ) : step === "plan" ? (
    <Chest level={0.7} className="mx-auto h-full w-auto" />
  ) : (
    <svg viewBox="0 0 200 128" className="block w-full" aria-hidden="true">
      {step === "operations" ? (
        <>
          <path d="M64 14h72v66H64z" fill="#e6dac0" stroke="#211809" strokeWidth="1.600" />
          <path d="M74 28h52M74 38h52M74 48h36M74 58h44" stroke="#8d7f63" strokeWidth="2.400" />
          <path d="M24 78H176V112H24z" fill="url(#v-iron)" stroke="#111" strokeWidth="2" />
          <path d="M25 79H175" stroke="#a5a4ab" strokeWidth="1.400" />
          <path d="M50 76h100v9H50z" fill="#070607" stroke="#a58a5c" strokeWidth="1.600" />
        </>
      ) : (
        [0, 1, 2, 3].map((i) => (
          <g key={i} fill="none">
            <ellipse cx={46 + i * 36} cy="64" rx="25" ry={i % 2 ? 6 : 16} stroke="#0c0b0d" strokeWidth="12" />
            <ellipse cx={46 + i * 36} cy="64" rx="25" ry={i % 2 ? 6 : 16} stroke={i === 2 ? "#c79c4a" : "#77767e"} strokeWidth="7.500" />
            <path d={`M${28 + i * 36} ${i % 2 ? 58 : 51}q18-7 36 0`} stroke={i === 2 ? "#f0dcae" : "#c3c2c8"} strokeWidth="1.700" />
          </g>
        ))
      )}
    </svg>
  );

/** The door of a safe, its wheel and its bolts: they turn and draw back when one stands before it. */
export const Safe = ({ kind }: { kind: BudgetAccount["kind"] }) => (
  <svg viewBox="0 0 200 128" className="v-safe block w-full" aria-hidden="true">
    <rect x="2" y="2" width="196" height="124" rx="5" fill="#121114" stroke="#000" strokeWidth="2" />
    <path d="M4 4H196" stroke="#a5a4ab" strokeOpacity=".55" strokeWidth="1.200" />
    <g className="v-safe-bolts">
      {[34, 64, 94].map((y) => (
        <path key={y} d={`M176 ${y - 6}h19v12h-19z`} fill="#a5a4ab" stroke="#111" strokeWidth="1.200" />
      ))}
    </g>
    <rect x="13" y="12" width="168" height="104" rx="3" fill="url(#v-iron)" stroke="#111" strokeWidth="2" />
    <path d="M15 14H179" stroke="#a5a4ab" strokeWidth="1.300" />
    <rect x="22" y="21" width="150" height="86" rx="2" fill="none" stroke="#111" strokeOpacity=".8" strokeWidth="1.600" />
    {[20, 174].flatMap((x) => [19, 109].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.300" fill="#a5a4ab" stroke="#111" strokeWidth=".8" />))}
    {[34, 94].map((y) => (
      <path key={y} d={`M5 ${y - 9}h15v18H5z`} fill="#6a6971" stroke="#111" strokeWidth="1.300" />
    ))}
    {kind === "credit" ? (
      <g>
        <path d="M58 58h78v7H58z" fill="#0b0a0b" stroke="#a58a5c" strokeWidth="2" />
        <g className="v-safe-card">
          <path d="M66 62h62v34H66z" fill="#7a1b2c" stroke="#2a0710" strokeWidth="1.600" />
          <path d="M66 71h62v7H66z" fill="#2a0710" />
          <path d="M72 88h20" stroke="#ffb7c2" strokeWidth="2" />
        </g>
      </g>
    ) : (
      <g transform="translate(97 64)">
        <circle r="33" fill="#2b2a30" stroke="#111" strokeWidth="2" />
        {Array.from({ length: 24 }, (_, i) => (
          <path key={i} d="M0-31v4" stroke="#a5a4ab" strokeWidth={i % 6 ? 1 : 2} transform={`rotate(${i * 15})`} />
        ))}
        <g className="v-safe-wheel">
          {[0, 60, 120].map((a) => (
            <path key={a} d="M-24 0H24" stroke="#a58a5c" strokeWidth="5" strokeLinecap="round" transform={`rotate(${a})`} />
          ))}
          <circle r="17" fill="none" stroke="#a58a5c" strokeWidth="5" />
          <path d="M-14-9A17 17 0 0 1 5-16" fill="none" stroke="#f0dcae" strokeWidth="1.700" />
          <circle r="6" fill="#e2cd9f" stroke="#211809" strokeWidth="1.400" />
        </g>
      </g>
    )}
  </svg>
);

/** An account: its door, what it holds, and a place to drop its statement right on it. */
export function Door({ a, menu, onEdit, onCheck, onFile }: { a: BudgetAccount; menu: Parameters<typeof MenuButton>[0]["build"]; onEdit: () => void; onCheck: () => void; onFile: (f: File) => void }) {
  const t = useT();
  const [over, setOver] = useState(false);
  const gap = a.bankBalance ? a.bankBalance.cents - a.bankBalance.computed : 0;
  const drop = {
    onDragOver: (e: DragEvent) => (e.preventDefault(), setOver(true)),
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const f = e.dataTransfer.files[0];
      if (f) onFile(f);
    },
  };
  return (
    <li className={`v-door relative min-w-0 ${over ? "is-over" : ""}`} {...drop}>
      <button className="block w-full text-left" onClick={onEdit} aria-label={`${a.name}, ${euro(a.balance)}, ${t("common.edit")}`}>
        {a.kind === "cash" ? (
          <span className="flex aspect-[200/128] items-end justify-center">
            <Purse className="v-lift-purse h-[94%] w-auto" />
          </span>
        ) : (
          <Safe kind={a.kind} />
        )}
        <span className="v-ledge mt-[-2px] block" aria-hidden="true" />
        <span className="mt-3 block truncate pr-10 text-[17px] font-medium text-ivory-100">{a.name}</span>
        <span className={`figure mt-0.5 block text-[2.1rem] ${a.balance < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(a.balance)}</span>
        <span className="mt-1 block text-[13px] leading-snug text-ivory-400">
          {over ? (
            t("vault.dropOn")
          ) : (
            <>
              {t(`budget.kind.${a.kind}`)}
              {a.lastDate && `, ${t("budget.lastOperation", { date: fmtDay(a.lastDate) })}`}
            </>
          )}
        </span>
      </button>
      <span className="v-door-menu">
        <MenuButton build={menu} label={t("menu.more")} />
      </span>
      {gap !== 0 && (
        <button className="v-tag" onClick={onCheck}>
          {t("budget.gap", { amount: euro(Math.abs(gap)), date: fmtDay(a.bankBalance!.date) })}
        </button>
      )}
    </li>
  );
}

/** The letter box of the vault: statements go in there. */
export const Slot = () => (
  <span className="v-slot-mouth" aria-hidden="true">
    <span className="v-slot-sheet" />
  </span>
);

/** The tube between a bank and the vault. Traced while nothing is linked; its gold runs while operations are fetched, and comes nearer at each step of the setup. */
export const Tube = ({ linked, busy = false, part = 0 }: { linked: boolean; busy?: boolean; part?: number }) => (
  <svg viewBox="0 0 400 112" className={`v-tube block w-full ${linked ? "is-linked" : ""} ${busy ? "is-busy" : ""}`} aria-hidden="true">
    <g stroke="#111" strokeWidth="1.600">
      <path d="M8 40 52 14 96 40Z" fill="#8f8a80" />
      <path d="M10 39 52 14.500 94 39" fill="none" stroke="#efe6d2" strokeWidth="1.400" />
      <circle cx="52" cy="30" r="4.500" fill="#2b2a30" />
      <path d="M12 41H92V48H12z" fill="#6a665e" />
      {[17, 35, 57, 75].map((x) => (
        <path key={x} d={`M${x} 48h11v40H${x}z`} fill="#8f8a80" />
      ))}
      {[17, 35, 57, 75].map((x) => (
        <path key={x} d={`M${x + 6} 49h5v38h-5z`} fill="url(#v-shade)" stroke="none" />
      ))}
      <path d="M46 56h11v32H46z" fill="#0b0a0b" stroke="none" />
      <path d="M8 88H96V96H8zM3 96H101V104H3z" fill="#6a665e" />
      <path d="M3 97H101" stroke="#c9c1b0" strokeWidth="1.200" />
    </g>
    <path className="v-tube-wall" d="M96 72H128C150 72 150 34 172 34H228C250 34 250 72 272 72H304" />
    <path className="v-tube-gold" d="M96 72H128C150 72 150 34 172 34H228C250 34 250 72 272 72H304" pathLength="100" />
    <path className="v-tube-part" d="M96 72H128C150 72 150 34 172 34H228C250 34 250 72 272 72H304" pathLength="100" style={{ strokeDashoffset: 100 - 100 * (linked ? 1 : part) }} />
    {[150, 200, 250].map((x, i) => (
      <path key={x} d={i === 1 ? "M194 23h12v22h-12z" : `M${x - 7} 43h14v20h-14z`} fill="#6a6971" stroke="#111" strokeWidth="1.400" />
    ))}
    <g>
      <rect x="302" y="22" width="92" height="82" rx="3" fill="#121114" stroke="#000" strokeWidth="1.600" />
      <rect x="309" y="29" width="78" height="68" rx="2" fill="url(#v-iron)" stroke="#111" strokeWidth="1.600" />
      <path d="M303 23H393" stroke="#a5a4ab" strokeWidth="1.200" />
      <circle cx="348" cy="63" r="20" fill="#2b2a30" stroke="#111" strokeWidth="1.600" />
      <g transform="translate(348 63)">
        <g className="v-tube-wheel" stroke="#a58a5c" strokeWidth="3.600" strokeLinecap="round" fill="none">
          <path d="M-15 0H15M-7.500-13 7.500 13M7.500-13-7.500 13" />
          <circle r="10" />
        </g>
      </g>
    </g>
  </svg>
);
