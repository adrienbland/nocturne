import { useEffect } from "react";
import type { Activity, TimetableData } from "../lib/school";
import { useT } from "../i18n";
import { notify } from "../lib/notify";
import { setUi } from "../lib/ui";
import { useQuery } from "@tanstack/react-query";
import type { DeadlineItem, ExamItem } from "@nocturne/shared";
import { api } from "../lib/api";

/**
 * Sends each reminder once (remembered in localStorage), while Nocturne is open (in the desktop
 * app it stays open in the tray):
 * - exam: the evening before (19:00) and one hour before;
 * - deadline: when it is due within 24 h, and once a day while overdue;
 * - a new exam appeared (picked up from a notice by mail).
 */
const KEY = "nocturne.notified";
const SEEN = "nocturne.seenExams";

function sentSet(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

const ACT = "nocturne.activity.notified";

export function Reminders() {
  const t = useT();
  // Refreshed in the background too: the desktop app sits in the tray for hours.
  const bg = { refetchInterval: 10 * 60_000, refetchIntervalInBackground: true };
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => api<ExamItem[]>("/api/exams"), ...bg }).data;
  const deadlines = useQuery({ queryKey: ["deadlines"], queryFn: () => api<DeadlineItem[]>("/api/deadlines"), ...bg }).data;
  const activity = useQuery({ queryKey: ["activity"], queryFn: () => api<Activity[]>("/api/activity"), ...bg }).data;
  const timetable = useQuery({ queryKey: ["timetable"], queryFn: () => api<TimetableData>("/api/timetable"), ...bg }).data;

  // The tray's "Lancer un sablier" asks the page to open the timer.
  useEffect(() => {
    const open = () => setUi({ focus: true });
    window.addEventListener("nocturne:focus", open);
    return () => window.removeEventListener("nocturne:focus", open);
  }, []);

  useEffect(() => {
    if (!exams || !deadlines) return;
    const check = () => {
      const now = Date.now();
      const sent = sentSet();
      const once = (key: string, title: string, body: string) => {
        if (sent[key]) return;
        sent[key] = now;
        notify(title, body);
      };
      const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      for (const e of exams) {
        const start = new Date(e.startsAt).getTime();
        if (start < now) continue;
        const eve = new Date(e.startsAt);
        eve.setDate(eve.getDate() - 1);
        eve.setHours(19, 0, 0, 0);
        const where = e.room ? ` · ${t("exams.room")} ${e.room}` : "";
        if (now >= eve.getTime() && start - now > 3 * 3600_000)
          once(`exam:${e.id}:eve`, t("notify.examTomorrow", { title: e.title }), `${time(e.startsAt)}${where}`);
        if (start - now <= 3600_000) once(`exam:${e.id}:1h`, t("notify.examSoon", { title: e.title }), `${time(e.startsAt)}${where}`);
      }

      const today = new Date().toLocaleDateString("sv-SE");
      for (const d of deadlines) {
        if (d.completed) continue;
        const due = new Date(d.dueAt).getTime();
        if (due < now) once(`dl:${d.id}:late:${today}`, t("notify.deadlineLate", { title: d.title }), t("notify.deadlineLateBody"));
        else if (due - now <= 24 * 3600_000)
          once(
            `dl:${d.id}:24h`,
            t("notify.deadlineSoon", { title: d.title }),
            new Date(d.dueAt).toLocaleString([], { weekday: "long", hour: "2-digit", minute: "2-digit" }),
          );
      }

      // New exams (from a notice by mail, or created on another device). The first run only takes note.
      const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN) || "null") ?? []);
      const first = localStorage.getItem(SEEN) === null;
      for (const e of exams)
        if (!seen.has(e.id)) {
          if (!first && new Date(e.startsAt).getTime() > now)
            notify(
              t("notify.newExam"),
              `${e.title} · ${new Date(e.startsAt).toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`,
            );
          seen.add(e.id);
        }
      localStorage.setItem(SEEN, JSON.stringify([...seen]));

      // Classes: 20 minutes before.
      for (const c of timetable?.seances ?? []) {
        const start = new Date(c.startsAt).getTime();
        if (start > now && start - now <= 20 * 60_000)
          once(
            `class:${c.code}:${c.startsAt}`,
            t("notify.classSoon", { title: c.title, n: Math.round((start - now) / 60_000) }),
            [time(c.startsAt), c.room].filter(Boolean).join(" · "),
          );
      }

      // What arrived by itself (notifications space). The first run only takes note.
      if (activity) {
        const last = localStorage.getItem(ACT);
        const fresh = last ? activity.filter((a) => a.at > last && !a.read) : [];
        if (fresh.length > 4)
          notify(
            t("notify.activityMany", { n: fresh.length }),
            fresh
              .slice(0, 3)
              .map((a) => a.title)
              .join(" · "),
          );
        else for (const a of fresh.reverse()) notify(a.title, a.detail && !/^\d{4}-\d\d-\d\dT/.test(a.detail) ? a.detail : "");
        if (activity[0]) localStorage.setItem(ACT, activity[0].at > (last ?? "") ? activity[0].at : last!);
        else if (!last) localStorage.setItem(ACT, new Date().toISOString());
      }

      // Forget reminders older than 60 days.
      for (const [k, at] of Object.entries(sent)) if (now - at > 60 * 86_400_000) delete sent[k];
      localStorage.setItem(KEY, JSON.stringify(sent));
    };
    check();
    const id = window.setInterval(check, 5 * 60_000);
    return () => clearInterval(id);
  }, [exams, deadlines, activity, timetable, t]);

  return null;
}
