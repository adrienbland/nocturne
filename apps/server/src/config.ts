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

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dataDir: string;
  webDist: string;
  appOrigin: string;
  trustProxy: boolean;
  passwordHash: string;
  authDisabled: boolean;
  cookieSecure: boolean;
  vaultPath: string;
  devProjectsPath: string;
  coursesPath: string;
  vaultCoursesDir: string;
  vaultName: string;
  gotenbergUrl: string;
  aiGatewayUrl: string;
  ollamaUrl: string;
  pterodactylUrl: string;
  remoteDesktopUrl: string;
  localConfig: Record<string, unknown>;
}

function loadLocalJson(): Record<string, unknown> {
  for (const path of [resolve(process.cwd(), "config.local.json"), resolve(process.cwd(), "../../config.local.json")]) {
    if (existsSync(path)) return JSON.parse(readFileSync(path, "utf-8")) as Record<string, unknown>;
  }
  return {};
}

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
    trustProxy: bool(env.TRUST_PROXY, false),
    passwordHash: env.AUTH_PASSWORD_HASH ?? "",
    // Only honoured outside production: never ship an open API.
    authDisabled: nodeEnv !== "production" && bool(env.AUTH_DISABLED, false),
    cookieSecure: bool(env.COOKIE_SECURE, nodeEnv === "production"),
    vaultPath: env.VAULT_PATH ?? "",
    coursesPath: env.COURSES_PATH ?? "",
    vaultCoursesDir: env.VAULT_COURSES_DIR ?? "",
    vaultName: env.VAULT_NAME ?? "",
    gotenbergUrl: env.GOTENBERG_URL ?? "",
    devProjectsPath: env.DEV_PROJECTS_PATH ?? "",
    aiGatewayUrl: env.AI_GATEWAY_URL ?? "",
    ollamaUrl: env.OLLAMA_URL ?? "",
    pterodactylUrl: env.PTERODACTYL_URL ?? "",
    remoteDesktopUrl: env.REMOTE_DESKTOP_URL ?? "",
    localConfig: loadLocalJson(),
  };
}
