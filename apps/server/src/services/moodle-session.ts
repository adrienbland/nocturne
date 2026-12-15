import { MoodleError, type MoodleConn, type Params } from "./moodle.js";
import type { ParcoursSource } from "./scenari.js";
import { SsoError, ssoSession, type SsoSession } from "./sso.js";

/**
 * Moodle through a signed-in session, for sites where the mobile-app web services are off:
 * the same AJAX calls the Moodle pages make (courses, course state, calendar), with the
 * session cookie and its sesskey. Answers are reshaped like the web services', so the plan
 * and the sync stay the same.
 */

interface StateSection {
  id: number | string;
  number?: number;
  section?: number;
  title?: string;
  name?: string;
  cmlist?: (number | string)[];
  visible?: boolean;
  uservisible?: boolean;
}
interface StateCm {
  id: number | string;
  name: string;
  module: string;
  url?: string;
  sectionid?: number | string;
  uservisible?: boolean;
  visible?: boolean;
}

export async function moodleSession(
  base: string,
  account: { username: string; password: string },
  f: typeof fetch = fetch,
  onTrace?: (t: string[]) => void,
): Promise<MoodleConn & { user: string; site: string; parcours: (cmid: number) => Promise<ParcoursSource> }> {
  const s = ssoSession(account.username, account.password, f);
  let page: { url: string; html: string };
  try {
    await s.open(`${base}/login/index.php?authCAS=CAS`);
    page = await s.open(`${base}/my/`);
  } catch (e) {
    onTrace?.(s.trace);
    throw e;
  }
  const sesskey = /"sesskey":"([^"]+)"/.exec(page.html)?.[1];
  if (!sesskey || /\/login\/index\.php/.test(page.url)) {
    onTrace?.(s.trace);
    throw new SsoError("Signed in to the school, but Moodle did not open the session.", "flow");
  }
  const site = (/<title>([^<]*)<\/title>/i.exec(page.html)?.[1] ?? "Moodle").split("|").pop()!.trim();
  const user =
    decodeHtml(
      /class="[^"]*\busertext\b[^"]*"[^>]*>\s*([^<]+)</i.exec(page.html)?.[1] ??
        /<img[^>]*class="[^"]*userpicture[^"]*"[^>]*alt="([^"]+)"/i.exec(page.html)?.[1] ??
        "",
    )
      .replace(/^(Image de|Picture of)\s+/i, "")
      .trim() || account.username;

  const ajax = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const r = await s.fetch(`${base}/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskey)}&info=${fn}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify([{ index: 0, methodname: fn, args }]),
    });
    if (!r.ok) throw new MoodleError(`Moodle answered ${r.status} to ${fn}.`, "http");
    const data = (await r.json()) as
      { error?: boolean | string; data?: unknown; exception?: { message?: string; errorcode?: string } }[] | { error: string; errorcode?: string };
    const one = Array.isArray(data) ? data[0] : data;
    if (!one || (one as { error?: unknown }).error) {
      const ex = (one as { exception?: { message?: string; errorcode?: string } })?.exception;
      const code = ex?.errorcode ?? (one as { errorcode?: string })?.errorcode ?? "moodle";
      throw new MoodleError(ex?.message ?? String((one as { error?: unknown })?.error ?? "Moodle error."), code === "servicerequireslogin" ? "token" : code);
    }
    return (one as { data: T }).data;
  };

  /** Follows redirects inside the session; returns the final response (or the non-http target). */
  const follow = async (url: string, init?: RequestInit): Promise<{ res: Response | null; url: string }> => {
    let u = url;
    for (let i = 0; i < 10; i++) {
      const r = await s.fetch(u, i === 0 ? init : undefined);
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const next = new URL(loc, u);
        if (!/^https?:$/.test(next.protocol)) return { res: null, url: next.href };
        u = next.href;
        continue;
      }
      return { res: r, url: u };
    }
    throw new MoodleError("Too many redirects.", "http");
  };
  /** Where a resource / URL activity leads, without downloading it. */
  const target = async (viewUrl: string): Promise<string | null> => {
    const r = await s.fetch(viewUrl);
    const loc = r.headers.get("location");
    await r.body?.cancel().catch(() => undefined);
    return loc ? new URL(loc, viewUrl).href : null;
  };

  const contents = async (courseid: number) => {
    const raw = await ajax<string | Record<string, unknown>>("core_courseformat_get_state", { courseid });
    const state = (typeof raw === "string" ? JSON.parse(raw) : raw) as { section?: StateSection[]; cm?: StateCm[] };
    const cms = new Map((state.cm ?? []).map((c) => [String(c.id), c]));
    const out = [];
    for (const sec of state.section ?? []) {
      const modules = [];
      for (const id of sec.cmlist ?? []) {
        const cm = cms.get(String(id));
        if (!cm || cm.uservisible === false) continue;
        const view = cm.url ?? `${base}/mod/${cm.module}/view.php?id=${cm.id}`;
        const mod: {
          id: number;
          name: string;
          modname: string;
          url: string;
          contents: { type: "file" | "url"; filename: string; fileurl: string; filepath?: string; timemodified?: number }[];
        } = {
          id: Number(cm.id),
          name: cm.name,
          modname: cm.module,
          url: view,
          contents: [],
        };
        if (cm.module === "resource") {
          const to = await target(`${base}/mod/resource/view.php?id=${cm.id}&redirect=1`);
          const m = to && /\/pluginfile\.php\/\d+\/mod_resource\/content\/(\d+)\/(.+?)(?:\?|$)/.exec(to);
          if (to && m) mod.contents.push({ type: "file", filename: decodeURIComponent(m[2]!.split("/").pop()!), fileurl: to, timemodified: Number(m[1]) });
        } else if (cm.module === "url") {
          const to = await target(`${base}/mod/url/view.php?id=${cm.id}&redirect=1`);
          if (to) mod.contents.push({ type: "url", filename: cm.name, fileurl: to });
        } else if (cm.module === "folder") {
          mod.contents.push({ type: "file", filename: `${cm.name}.zip`, filepath: "/", fileurl: `${base}/mod/folder/download_folder.php?id=${cm.id}` });
        } else if (cm.module === "page") {
          mod.contents.push({ type: "file", filename: "index.html", fileurl: `${base}/mod/page/view.php?id=${cm.id}` });
        }
        modules.push(mod);
      }
      out.push({
        id: Number(sec.id),
        name: sec.title ?? sec.name ?? "",
        summary: "",
        uservisible: sec.uservisible !== false && sec.visible !== false,
        modules,
      });
    }
    return out;
  };

  const call = async <T>(fn: string, params: Params = {}): Promise<T> => {
    switch (fn) {
      case "core_webservice_get_site_info":
        return { sitename: site, userid: 0, fullname: user } as T;
      case "core_enrol_get_users_courses": {
        const r = await ajax<{ courses: { id: number; fullname: string; shortname: string; enddate?: number; hidden?: boolean; visible?: boolean }[] }>(
          "core_course_get_enrolled_courses_by_timeline_classification",
          { offset: 0, limit: 0, classification: "all", sort: "fullname", customfieldname: "", customfieldvalue: "" },
        );
        return r.courses.map((c) => ({ ...c, visible: c.visible === false ? 0 : 1 })) as T;
      }
      case "core_course_get_contents":
        return (await contents(Number(params.courseid))) as T;
      case "core_calendar_get_action_events_by_timesort":
        return ajax<T>(fn, { timesortfrom: params.timesortfrom, limitnum: params.limitnum ?? 50 });
      default:
        throw new MoodleError(`${fn} is not available without the web services.`, "unavailable");
    }
  };

  return {
    call,
    fileUrl: (u) => u,
    fetch: async (url, init) => {
      const { res } = await follow(url, init);
      if (!res) throw new MoodleError("Redirected outside Moodle.", "http");
      return res;
    },
    pages: "full",
    user,
    site,
    /** Opens a "parcours" LTI activity and returns its Scenari publication. */
    parcours: async (cmid: number): Promise<ParcoursSource> => {
      const player = await s.open(`${base}/mod/lti/launch.php?id=${cmid}&triggerview=0`);
      const origin = new URL(player.url).origin;
      const r = await s.fetch(
        `${origin}/~~distrib/run/u/distribEngine?cdaction=GetSessionInfo&options=${encodeURIComponent(JSON.stringify({ "project.comps": true }))}`,
      );
      if (!r.ok) throw new MoodleError(`Parcours: HTTP ${r.status}`, "http");
      // The portal session keeps every activity opened so far: take this launch's project.
      const info = (await r.json()) as { projects?: Record<string, { comps?: { depotPath?: string }[] }> };
      const conn = new URL(player.url).searchParams.get("ltiConnectionId");
      const comps = (conn && info.projects?.[conn]?.comps) || [];
      const path = comps.map((c) => c.depotPath).find((p) => p && /\/index\.html$/.test(p));
      if (!path) throw new MoodleError("Parcours: no publication found.", "http");
      const depot = new URL(path.replace(/index\.html$/, ""), origin).href;
      return {
        depot,
        get: async (url: string) => {
          const { res } = await follow(url);
          if (!res) throw new MoodleError("Redirected outside the parcours.", "http");
          return res;
        },
      };
    },
  };
}

function decodeHtml(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export type { SsoSession };
