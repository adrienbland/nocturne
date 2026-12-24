/** The logos: one picture for a project, a running application, a shop or a technology. */

export type LogoKind = "app" | "project" | "brand";
export interface LogoAsk {
  kind: LogoKind;
  name: string;
  /** What else is known of it: the image of a container, the address of a portal… separated by spaces. */
  hint?: string;
}
export type LogoFrom = "upload" | "repo" | "library";
export interface LogoFound {
  /** The file, named after its content: "/api/logos/file/<id>" never changes. */
  id: string;
  /** The version drawn for a light page, when there is one. */
  light?: string;
  from: LogoFrom;
  /** Chosen by hand. */
  picked?: boolean;
}
export interface LogoAnswers {
  /** By "kind|name|hint". Null: nothing is known, a monogram is drawn. */
  found: Record<string, LogoFound | null>;
  /** Still being downloaded: to ask again in a moment. */
  later: string[];
}
/** What can be chosen instead. */
export interface LogoOptions {
  current: LogoFound | null;
  /** Pictures of the repository, the best first. */
  repo: { path: string; hash: string }[];
  library: { lib: string; slug: string; title: string }[];
}
