import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dataDir: string;
  vaultPath: string;
  devProjectsPath: string;
  aiGatewayUrl: string;
  ollamaUrl: string;
  pterodactylUrl: string;
  remoteDesktopUrl: string;
  localConfig: Record<string, unknown>;
}

function loadLocalJson(): Record<string, unknown> {
  const candidates = [
    resolve(process.cwd(), "config.local.json"),
    resolve(process.cwd(), "../../config.local.json"),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      return JSON.parse(readFileSync(path, "utf-8")) as Record<string, unknown>;
    }
  }
  return {};
}

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT ?? 4200),
    host: process.env.HOST ?? "0.0.0.0",
    nodeEnv: process.env.NODE_ENV ?? "development",
    dataDir: process.env.DATA_DIR ?? "./data",
    vaultPath: process.env.VAULT_PATH ?? "",
    devProjectsPath: process.env.DEV_PROJECTS_PATH ?? "",
    aiGatewayUrl: process.env.AI_GATEWAY_URL ?? "",
    ollamaUrl: process.env.OLLAMA_URL ?? "",
    pterodactylUrl: process.env.PTERODACTYL_URL ?? "",
    remoteDesktopUrl: process.env.REMOTE_DESKTOP_URL ?? "",
    localConfig: loadLocalJson(),
  };
}
