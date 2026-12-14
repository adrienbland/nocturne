/** One-event .ics file (Outlook, Google Calendar, phone calendars), downloaded from the browser. */
export function downloadIcs(ev: { title: string; start: string; durationMin?: number | null; allDay?: boolean; location?: string | null; description?: string | null }) {
  const esc = (s: string) => s.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = (d: Date) => d.toLocaleDateString("sv-SE").replace(/-/g, "");
  const start = new Date(ev.start.length === 10 ? `${ev.start}T12:00:00` : ev.start);
  const allDay = ev.allDay || ev.start.length === 10;
  const end = allDay ? new Date(start.getTime() + 86_400_000) : new Date(start.getTime() + (ev.durationMin || 60) * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nocturne//FR",
    "BEGIN:VEVENT",
    `UID:${crypto.randomUUID()}@nocturne`,
    `DTSTAMP:${utc(new Date())}`,
    allDay ? `DTSTART;VALUE=DATE:${day(start)}` : `DTSTART:${utc(start)}`,
    allDay ? `DTEND;VALUE=DATE:${day(end)}` : `DTEND:${utc(end)}`,
    `SUMMARY:${esc(ev.title)}`,
    ev.location ? `LOCATION:${esc(ev.location)}` : "",
    ev.description ? `DESCRIPTION:${esc(ev.description)}` : "",
    // Reminder the evening before and one hour before.
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(ev.title)}`, "TRIGGER:-PT12H", "END:VALARM",
    allDay ? "" : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(ev.title)}`, "TRIGGER:-PT1H", "END:VALARM"].join("\r\n"),
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
  a.download = `${ev.title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 80)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
