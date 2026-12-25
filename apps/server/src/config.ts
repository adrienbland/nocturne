import { config as loadDotenv } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// `.env` lives at the repo root; dev runs from apps/server.
for (const p of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")]) {
  if (existsSync(p)) {
    loadDotenv({ path: p });
    break;
  }
}

export interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  folder: string;
  /** Only mails from these addresses / domains (empty: any sender). */
  from: string[];
  keywords: string[];
  pollMinutes: number;
  /** Accept self-signed certificates (local test servers only, refused in production). */
  insecure: boolean;
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dataDir: string;
  webDist: string;
  appOrigin: string;
  /** true, or the number of proxies in front (1: only the last X-Forwarded-For entry is believed). */
  trustProxy: boolean | number | string;
  passwordHash: string;
  authDisabled: boolean;
  cookieSecure: boolean;
  vaultPath: string;
  devProjectsPath: string;
  coursesPath: string;
  vaultCoursesDir: string;
  vaultName: string;
  gotenbergUrl: string;
  runnerUrl: string;
  agentUrl: string;
  backupPath: string;
  agentToken: string;
  runnerToken: string;
  aiGatewayUrl: string;
  aiGatewayKey: string;
  aiModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  /** Look up unknown shops in the public register of companies: their name leaves the server. */
  shopRegistry: boolean;
  pterodactylUrl: string;
  remoteDesktopUrl: string;
  guacUser: string;
  guacPassword: string;
  mail: MailConfig;
  discordWebhookUrl: string;
  /** Where the Windows app is downloaded (the GitHub releases page), shown in Settings. */
  desktopDownloadUrl: string;
  /** The school's Moodle (https://…), for the course sync. The token is pasted in Settings. */
  moodleUrl: string;
  /** The school portal (ENT) behind the same login, for the timetable (https://…). */
  portalUrl: string;
  localConfig: Record<string, unknown>;
}

function loadLocalJson(): Record<string, unknown> {
  for (const path of [resolve(process.cwd(), "config.local.json"), resolve(process.cwd(), "../../config.local.json")]) {
    if (existsSync(path)) return JSON.parse(readFileSync(path, "utf-8")) as Record<string, unknown>;
  }
  return {};
}

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
const bool = (v: string | undefined, fallback: boolean) => (v === undefined || v === "" ? fallback : v === "true" || v === "1");

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  return {
    port: Number(env.PORT ?? 4200),
    host: env.HOST ?? "0.0.0.0",
    nodeEnv,
    dataDir: env.DATA_DIR ?? "./data",
    webDist: env.WEB_DIST ?? "",
    appOrigin: env.APP_ORIGIN ?? "",
    // A hop count, the proxies' own addresses ("172.25.0.1", CIDR allowed), or true / false.
    trustProxy: /^\d+$/.test(env.TRUST_PROXY ?? "")
      ? Number(env.TRUST_PROXY)
      : /^[\d.:/a-f, ]+$/i.test(env.TRUST_PROXY ?? "") && /[.:]/.test(env.TRUST_PROXY ?? "")
        ? env.TRUST_PROXY!
        : bool(env.TRUST_PROXY, false),
    passwordHash: env.AUTH_PASSWORD_HASH ?? "",
    // Only honoured outside production: never ship an open API.
    authDisabled: nodeEnv !== "production" && bool(env.AUTH_DISABLED, false),
    cookieSecure: bool(env.COOKIE_SECURE, nodeEnv === "production"),
    vaultPath: env.VAULT_PATH ?? "",
    coursesPath: env.COURSES_PATH ?? "",
    vaultCoursesDir: env.VAULT_COURSES_DIR ?? "",
    vaultName: env.VAULT_NAME ?? "",
    gotenbergUrl: env.GOTENBERG_URL ?? "",
    runnerUrl: env.RUNNER_URL ?? "",
    agentUrl: env.AGENT_URL ?? "",
    backupPath: env.BACKUP_PATH ?? "",
    agentToken: env.AGENT_TOKEN ?? "",
    runnerToken: env.RUNNER_TOKEN ?? "",
    devProjectsPath: env.DEV_PROJECTS_PATH ?? "",
    aiGatewayUrl: env.AI_GATEWAY_URL ?? "",
    aiGatewayKey: env.AI_GATEWAY_API_KEY ?? "",
    aiModel: env.AI_DEFAULT_MODEL || "gpt-4o",
    ollamaUrl: env.OLLAMA_URL ?? "",
    ollamaModel: env.OLLAMA_DEFAULT_MODEL || "qwen2.5:7b",
    shopRegistry: bool(env.SHOP_REGISTRY, false),
    pterodactylUrl: env.PTERODACTYL_URL ?? "",
    remoteDesktopUrl: (env.REMOTE_DESKTOP_URL ?? "").replace(/\/+$/, ""),
    guacUser: env.GUAC_USER ?? "",
    guacPassword: env.GUAC_PASSWORD ?? "",
    mail: {
      host: env.MAIL_IMAP_HOST || "imap.gmail.com",
      port: Number(env.MAIL_IMAP_PORT || 993),
      user: env.MAIL_IMAP_USER ?? "",
      // App passwords are shown with spaces ("abcd efgh …"); IMAP wants them without.
      password: (env.MAIL_IMAP_PASSWORD ?? "").replace(/\s+/g, ""),
      folder: env.MAIL_FOLDER || "INBOX",
      from: list(env.MAIL_FROM_FILTER),
      keywords: list(env.MAIL_KEYWORDS).length ? list(env.MAIL_KEYWORDS) : ["convocation", "convoqué", "examen", "épreuve", "cctl", "soutenance", "partiel"],
      pollMinutes: Math.max(5, Number(env.MAIL_POLL_MINUTES || 15)),
      insecure: nodeEnv !== "production" && bool(env.MAIL_IMAP_INSECURE, false),
    },
    discordWebhookUrl: env.DISCORD_WEBHOOK_URL ?? "",
    portalUrl: /^https:\/\/[^/]+/.test(env.SCHOOL_PORTAL_URL ?? "") ? env.SCHOOL_PORTAL_URL!.replace(/\/+$/, "") : "",
    moodleUrl: /^https:\/\/[^/]+/.test(env.MOODLE_URL ?? "") ? env.MOODLE_URL!.replace(/\/+$/, "") : "",
    desktopDownloadUrl: /^https:\/\//.test(env.DESKTOP_DOWNLOAD_URL ?? "") ? env.DESKTOP_DOWNLOAD_URL! : "",
    localConfig: loadLocalJson(),
  };
}
