import type { Budget } from "./budget.js";
import { labelKey } from "./budget-import.js";
import { norm } from "./budget-money.js";

/**
 * Shops nobody recognised, looked up in the public register of French companies: its activity code says
 * what a shop sells. Off unless SHOP_REGISTRY is set, because a name then leaves the server. Only the name
 * of the shop of a card payment does, once: never an amount, a date, a transfer or a direct debit, which
 * may name a person.
 */
const URL_ = "https://recherche-entreprises.api.gouv.fr/search";
/** The register allows seven calls a second. */
const PACE_MS = 300;
const RETRY_MS = 30 * 60_000;
/** The name and the town both match: filled in. The name alone: to confirm. */
const CERTAIN = 0.92;
const LIKELY = 0.65;

/** Activity code (its first characters, the longest wins) to category. "~": says little, to confirm. */
const ACTIVITIES: Record<string, string> = Object.fromEntries(
  `car 45 47.3 52.21 77.11 85.53
groceries 47.11 47.2 10.71 10.13
restaurants 56 ~47.99B
canteen 56.29
sport 47.64 93.1 85.51
clothes 47.71 47.72 14
tech 47.4 95.1
home 47.5 43 31
leisure 47.61 47.62 47.63 59.14 90 91 93.2 ~94
health 47.73 47.74 47.78A 86
care 47.75 96.02 96.04
gifts 47.76 47.77
shopping 47.65 47.78C 47.79 47.8 ~47.9 53 ~47.19
travel 55 79
games 58.21
software 58.2 62 63
phone 61
insurance 65.1 65.2
studies 85
transit 49.1 49.3 50 51
energy 35 36
taxes ~84
rent ~68.2 ~68.3`
    .split("\n")
    .flatMap((l) => {
      const [category, ...codes] = l.split(" ") as [string, ...string[]];
      return codes.map((c) => [c.replace("~", ""), c.startsWith("~") ? `~${category}` : category]);
    }),
);
export function categoryOfActivity(code: string): { categoryId: string; weak: boolean } | null {
  for (let n = code.length; n >= 2; n--) {
    const c = ACTIVITIES[code.slice(0, n)];
    if (c) return { categoryId: c.replace("~", ""), weak: c.startsWith("~") };
  }
  return null;
}

interface Place {
  libelle_commune?: string | null;
  liste_enseignes?: string[] | null;
  nom_commercial?: string | null;
  activite_principale?: string | null;
}
interface Company {
  nom_complet?: string | null;
  nom_raison_sociale?: string | null;
  sigle?: string | null;
  activite_principale?: string | null;
  siege?: Place | null;
  matching_etablissements?: Place[] | null;
}
const LEGAL = /^(SAS|SASU|SARL|SNC|EURL|SA|SCI|EARL|GAEC|STE|SOCIETE|ETS)\s+|\s+(SAS|SASU|SARL|SNC|EURL|SA)$/g;
const bare = (s: string) => norm(s).replace(LEGAL, "").trim();
/** "NOM (ENSEIGNE)" holds two names. */
const names = (s: string | null | undefined) => (s ? s.split(/[()]/).map(bare).filter((n) => n.length >= 3) : []);

export interface Match {
  categoryId: string;
  confidence: number;
  name: string;
}
/** Head offices, holdings and walls: what they do says nothing of the shop. */
const BEHIND = /^(68\.2|70\.1|64\.2)/;
/** The company a label speaks of: its whole name first, then nothing or the start of a town where it is (banks cut labels short). */
export function matchShop(label: string, companies: Company[]): Match | null {
  const s = bare(label);
  const found: Match[] = [];
  for (const c of companies)
    for (const e of [...(c.siege ? [c.siege] : []), ...(c.matching_etablissements ?? [])]) {
      const town = norm(e.libelle_commune ?? "");
      const main = c.activite_principale ?? "";
      const here = e.activite_principale ?? "";
      const judge = (name: string, code: string) => {
        // The name of a town is not the name of a shop.
        if ((s !== name && !s.startsWith(`${name} `)) || name === town) return;
        const activity = categoryOfActivity(code);
        if (!activity) return;
        const rest = s.slice(name.length).trim();
        const there = rest.length >= 2 && (town.startsWith(rest) || town.replace(/^SAINT(E?) /, "ST$1 ").startsWith(rest));
        // Words left that are not its town: a branch the register did not list, if the name says enough by itself.
        if (!there && (name.length < 4 || (rest && !/\w{3,} .*\w{3,}/.test(name)))) return;
        found.push({ categoryId: activity.categoryId, confidence: there && !activity.weak ? CERTAIN : LIKELY, name });
      };
      // A company sells what it is registered for, whatever its annexes do; a sign speaks for its own place.
      for (const name of [c.nom_complet, c.nom_raison_sociale, c.sigle].flatMap(names)) judge(name, BEHIND.test(main) && here ? here : main || here);
      for (const name of [e.nom_commercial, ...(e.liste_enseignes ?? [])].flatMap(names)) judge(name, here || main);
    }
  const most = Math.max(0, ...found.map((f) => f.confidence));
  const best = found.filter((f) => f.confidence === most);
  // Two companies of that name in different trades: no telling which one was paid.
  return best[0] && best.every((f) => f.categoryId === best[0]!.categoryId) ? best[0] : null;
}

export class BudgetRegistry {
  private busy: Promise<void> | null = null;
  private restUntil = 0;
  readonly on: boolean;
  constructor(
    private budget: Budget,
    c: { shopRegistry: boolean },
    private fetcher: typeof fetch = fetch,
    private wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)),
  ) {
    this.on = c.shopRegistry;
  }
  /** Looks up what is new, behind. One run at a time; an answer missing puts it to rest for a while. */
  wake(): Promise<void> {
    if (!this.on || Date.now() < this.restUntil) return Promise.resolve();
    return (this.busy ??= this.run().finally(() => (this.busy = null)));
  }

  private async run() {
    await new Promise((ok) => setImmediate(ok));
    try {
      for (const shop of this.budget.unlisted()) {
        const m = await this.look(labelKey(shop.raw));
        this.budget.answer([{ key: shop.key, categoryId: m?.categoryId ?? null, confidence: m?.confidence ?? 0, reason: m?.name ?? "" }], "registry");
      }
    } catch {
      this.restUntil = Date.now() + RETRY_MS;
    }
  }
  /** All the words, then fewer: the register does not know a town cut short. */
  private async look(label: string): Promise<Match | null> {
    const words = bare(label).split(" ");
    let found: Match | null = null;
    for (let n = words.length; n >= Math.max(1, words.length - 3); n--) {
      const q = words.slice(0, n).join(" ");
      if (q.length < 4) break;
      const m = matchShop(label, await this.search(q));
      if (m && (!found || m.confidence > found.confidence)) found = m;
      if (found?.confidence === CERTAIN) break;
    }
    return found;
  }
  private async search(q: string): Promise<Company[]> {
    await this.wait(PACE_MS);
    const r = await this.fetcher(`${URL_}?${new URLSearchParams({ q, per_page: "25", etat_administratif: "A" })}`, { headers: { "user-agent": "nocturne", accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    // A question it refuses is a shop it does not know; anything else is a register that is not there.
    if (r.status === 400) return [];
    if (!r.ok) throw new Error(`registry: ${r.status}`);
    return ((await r.json()) as { results?: Company[] }).results ?? [];
  }
}
