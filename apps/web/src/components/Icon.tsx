/** Line icons, 20×20 grid, 1.6 stroke. Drawn for Nocturne, no icon font. */
const icons = {
  home: "M3.5 9.2 10 3.5l6.5 5.7V16a.5.5 0 0 1-.5.5h-4v-4.5h-4v4.5H4a.5.5 0 0 1-.5-.5Z",
  contracts: "M7.5 5.5h9M7.5 10h9M7.5 14.5h9M3.6 5.5h.8M3.6 10h.8M3.6 14.5h.8",
  deadlines: "M6 2.8h8M6 17.2h8M6.8 2.8c0 4.2 6.4 4.4 6.4 7.2S6.8 13 6.8 17.2M13.2 2.8c0 4.2-6.4 4.4-6.4 7.2s6.4 3 6.4 7.2",
  bosses:
    "M10 2.8c3.7 0 6.2 2.6 6.2 6 0 2.1-1 3.6-2.4 4.4v2.6a.7.7 0 0 1-.7.7H6.9a.7.7 0 0 1-.7-.7v-2.6C4.8 12.4 3.8 10.9 3.8 8.8c0-3.4 2.5-6 6.2-6ZM7.4 9.4h.1M12.5 9.4h.1M8.8 16.5v-2M11.2 16.5v-2",
  habits: "M3.5 3.5h5v5h-5ZM11.5 3.5h5v5h-5ZM3.5 11.5h5v5h-5ZM11.5 11.5h5v5h-5Z",
  grimoire: "M4 3.5h9.5A2.5 2.5 0 0 1 16 6v10.5H6.5A2.5 2.5 0 0 1 4 14ZM4 14a2.5 2.5 0 0 1 2.5-2.5H16M10 5.8l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8Z",
  settings:
    "M10 7.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6ZM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4",
  search: "M8.8 3.5a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6ZM12.7 12.7l3.8 3.8",
  calendar: "M3.5 5h13v11.5h-13ZM3.5 8.5h13M7 3v3.5M13 3v3.5",
  note: "M4 3.5h12v9l-4 4H4ZM12 16.5v-4h4M7 7.5h6M7 10.5h3",
  more: "M4.5 10h.1M10 10h.1M15.5 10h.1",
  logout: "M8 3.5H4.5v13H8M12.5 6.5 16 10l-3.5 3.5M16 10H8",
  link: "M8.5 11.5l3-3M7 9.2 5.4 10.8a2.6 2.6 0 0 0 3.7 3.7L10.8 13M13 10.8l1.6-1.6a2.6 2.6 0 0 0-3.7-3.7L9.2 7",
  courses: "M3.5 4.5h3v11h-3ZM6.5 4.5h3v11h-3ZM10.6 5.2l2.9-.8 2.9 10.6-2.9.8ZM3.5 7.5h3M6.5 12.5h3",
  download: "M10 3.5v9M6.5 9 10 12.5 13.5 9M4 16.5h12",
  external: "M11.5 3.5h5v5M16.5 3.5 9.5 10.5M14 11.5v5h-10.5v-10.5h5",
  back: "M8.5 5 3.5 10l5 5M3.5 10h13",
  file: "M5 2.5h6.5l3.5 3.5v11.5H5ZM11.5 2.5V6H15",
  refresh: "M16 10a6 6 0 1 1-1.8-4.3M16 3.8v3.4h-3.4",
  timeline: "M2.5 10h15M5 6.5v7M10 4.5v11M15 7.5v5",
  exam: "M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM10 6v4l2.6 1.6",
  trash: "M4.5 6h11M8 6V4h4v2M6 6l.7 10.5h6.6L14 6",
  code: "M7 6 3 10l4 4M13 6l4 4-4 4M11 4l-2 12",
  play: "M6 4.5v11l9-5.5-9-5.5Z",
  folder: "M3 5.5h5l1.5 2H17v8H3v-10Z",
  server: "M3.5 4h13v5h-13zM3.5 11h13v5h-13zM6 6.5h.01M6 13.5h.01M9 6.5h5M9 13.5h5",
  flame:
    "M10 17.2c-3 0-5-2-5-4.8 0-2.6 1.8-4 2.8-5.6.6 1.2 1.3 1.8 2 2.1C9.6 6.6 10.6 4.4 12.2 2.8c.2 2.6 2.8 4.3 2.8 8.2 0 3.6-2 6.2-5 6.2ZM10 17.2c-1.3 0-2.2-.9-2.2-2.2 0-1.5 1.2-2.2 2.2-3.6 1 1.4 2.2 2.1 2.2 3.6 0 1.3-.9 2.2-2.2 2.2Z",
  target: "M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM10 6.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6ZM10 9.4v1.2",
} as const;

export type IconName = keyof typeof icons;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
