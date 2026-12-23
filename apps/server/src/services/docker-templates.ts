import type { ServiceTemplate } from "@nocturne/shared";

/**
 * Services ready to add. Each one: a pinned version, a health check, a memory limit, its data in a
 * named volume, the address and port in .env. "generate:N" becomes a random secret when it is created.
 */

interface Main {
  id: string;
  title: string;
  category: string;
  port: number;
  image: string;
  /** Port inside the container. */
  inside: number;
  health: string;
  mem: string;
  environment?: Record<string, string>;
  volumes?: string[];
  env?: string[];
  start?: string;
  /** Anything else of the main service, and other services. */
  more?: string;
  others?: string;
  named?: string[];
}

function build(m: Main): ServiceTemplate {
  const env = Object.entries(m.environment ?? {});
  const lines = [
    `name: ${m.id}`,
    "services:",
    `  ${m.id}:`,
    `    image: ${m.image}`,
    `    container_name: ${m.id}`,
    "    restart: unless-stopped",
    ...(m.more ? [m.more] : []),
    ...(env.length ? ["    environment:", ...env.map(([k, v]) => `      ${k}: ${v}`)] : []),
    ...(m.volumes ? ["    volumes:", ...m.volumes.map((v) => `      - ${v}`)] : []),
    "    ports:",
    `      - "\${BIND}:\${PORT}:${m.inside}"`,
    "    healthcheck:",
    `      test: ["CMD-SHELL", "${m.health}"]`,
    "      interval: 30s",
    "      timeout: 5s",
    "      retries: 5",
    `      start_period: ${m.start ?? "30s"}`,
    `    mem_limit: ${m.mem}`,
    ...(m.others ? [m.others] : []),
    // Its own small range: Docker runs out of networks to give after about thirty.
    "networks:\n  default:\n    ipam:\n      config:\n        - subnet: ${SUBNET}",
    ...(m.named ? ["volumes:", ...m.named.map((v) => `  ${v}:`)] : []),
  ];
  return { id: m.id, title: m.title, category: m.category, port: m.port, compose: lines.join("\n") + "\n", env: ["BIND={bind}", "PORT={port}", "SUBNET={subnet}", ...(m.env ?? [])].join("\n") + "\n" };
}
const wget = (url: string) => `wget -q -O /dev/null http://127.0.0.1:${url} || exit 1`;

const MAIN: Main[] = [
    { id: "uptime-kuma", title: "Uptime Kuma", category: "Surveillance", port: 4410, image: "louislam/uptime-kuma:2.5.13", inside: 3001, health: "extra/healthcheck", mem: "512m", volumes: ["data:/app/data"], named: ["data"], start: "60s" },
    { id: "changedetection", title: "changedetection.io", category: "Surveillance", port: 4411, image: "ghcr.io/dgtlmoon/changedetection.io:0.71.5", inside: 5000, health: "python3 -c \\\"import urllib.request as u; u.urlopen('http://127.0.0.1:5000/', timeout=4)\\\"", mem: "512m", environment: { TZ: "${TZ}" }, volumes: ["data:/datastore"], env: ["TZ=Europe/Paris"], named: ["data"] },
    { id: "ntfy", title: "ntfy", category: "Surveillance", port: 4412, image: "binwiederhier/ntfy:v2.39.0", inside: 80, health: wget("80/v1/health"), mem: "128m", more: '    command: ["serve"]', environment: { TZ: "${TZ}", NTFY_CACHE_FILE: "/var/cache/ntfy/cache.db" }, volumes: ["cache:/var/cache/ntfy"], env: ["TZ=Europe/Paris"], named: ["cache"] },
    { id: "freshrss", title: "FreshRSS", category: "Lecture", port: 4413, image: "freshrss/freshrss:1.31.0-alpine", inside: 80, health: wget("80/i/"), mem: "256m", environment: { TZ: "${TZ}", CRON_MIN: '"*/20"' }, volumes: ["data:/var/www/FreshRSS/data", "extensions:/var/www/FreshRSS/extensions"], env: ["TZ=Europe/Paris"], named: ["data", "extensions"] },
    { id: "linkding", title: "linkding", category: "Lecture", port: 4414, image: "sissbruecker/linkding:1.47.0-alpine", inside: 9090, health: "curl -fsS http://127.0.0.1:9090/health || exit 1", mem: "512m", environment: { LD_SUPERUSER_NAME: "${ADMIN_USER}", LD_SUPERUSER_PASSWORD: "${ADMIN_PASSWORD}" }, volumes: ["data:/etc/linkding/data"], env: ["ADMIN_USER=admin", "ADMIN_PASSWORD=generate:20"], named: ["data"] },
    {
      id: "paperless",
      title: "Paperless-ngx",
      category: "Documents",
      port: 4415,
      image: "ghcr.io/paperless-ngx/paperless-ngx:3.6.3",
      inside: 8000,
      health: "curl -fsS -o /dev/null http://127.0.0.1:8000 || exit 1",
      mem: "2g",
      start: "180s",
      more: "    depends_on:\n      broker:\n        condition: service_healthy",
      environment: { PAPERLESS_REDIS: "redis://broker:6379", PAPERLESS_SECRET_KEY: "${SECRET_KEY}", PAPERLESS_ADMIN_USER: "${ADMIN_USER}", PAPERLESS_ADMIN_PASSWORD: "${ADMIN_PASSWORD}", PAPERLESS_URL: "http://${BIND}:${PORT}", PAPERLESS_OCR_LANGUAGE: "fra+eng", PAPERLESS_TIME_ZONE: "${TZ}" },
      volumes: ["data:/usr/src/paperless/data", "media:/usr/src/paperless/media", "${CONSUME_DIR:-./consume}:/usr/src/paperless/consume"],
      env: ["TZ=Europe/Paris", "CONSUME_DIR=./consume", "ADMIN_USER=admin", "ADMIN_PASSWORD=generate:20", "SECRET_KEY=generate:50"],
      others: '  broker:\n    image: valkey/valkey:9-alpine\n    container_name: paperless-broker\n    restart: unless-stopped\n    volumes:\n      - broker:/data\n    healthcheck:\n      test: ["CMD", "valkey-cli", "ping"]\n      interval: 15s\n      timeout: 3s\n      retries: 5\n    mem_limit: 128m',
      named: ["data", "media", "broker"],
    },
    { id: "memos", title: "Memos", category: "Documents", port: 4416, image: "neosmemo/memos:26.11.3", inside: 5230, health: wget("5230/healthz"), mem: "256m", volumes: ["data:/var/opt/memos"], named: ["data"] },
    { id: "mealie", title: "Mealie", category: "Maison", port: 4417, image: "ghcr.io/mealie-recipes/mealie:v3.33.0", inside: 9000, health: "curl -fsS -o /dev/null http://127.0.0.1:9000/api/app/about || exit 1", mem: "1g", start: "60s", environment: { ALLOW_SIGNUP: '"false"', BASE_URL: "http://${BIND}:${PORT}", TZ: "${TZ}" }, volumes: ["data:/app/data"], env: ["TZ=Europe/Paris"], named: ["data"] },
    { id: "actual", title: "Actual Budget", category: "Maison", port: 4418, image: "actualbudget/actual-server:26.12.0-alpine", inside: 5006, health: wget("5006/"), mem: "512m", volumes: ["data:/data"], named: ["data"] },
    { id: "navidrome", title: "Navidrome", category: "Médias", port: 4419, image: "deluan/navidrome:0.66.0", inside: 4533, health: wget("4533/ping"), mem: "512m", environment: { ND_SCANNER_SCHEDULE: '"@every 1h"' }, volumes: ["data:/data", "${MUSIC_DIR:-./music}:/music:ro"], env: ["MUSIC_DIR=./music"], named: ["data"] },
    { id: "it-tools", title: "IT-Tools", category: "Dev", port: 4420, image: "corentinth/it-tools:2024.10.22-7ca5933", inside: 80, health: wget("80/"), mem: "64m" },
    {
      id: "postgres",
      title: "PostgreSQL + Adminer",
      category: "Dev",
      port: 4421,
      image: "adminer:6.3.2",
      inside: 8080,
      health: "php -r \\\"exit(@fsockopen('127.0.0.1', 8080) ? 0 : 1);\\\"",
      mem: "128m",
      more: "    depends_on:\n      db:\n        condition: service_healthy",
      environment: { ADMINER_DEFAULT_SERVER: "db" },
      env: ["DB_USER=app", "DB_NAME=app", "DB_PASSWORD=generate:32"],
      others: '  db:\n    image: postgres:18.7-alpine\n    container_name: postgres-db\n    restart: unless-stopped\n    environment:\n      POSTGRES_USER: ${DB_USER}\n      POSTGRES_PASSWORD: ${DB_PASSWORD}\n      POSTGRES_DB: ${DB_NAME}\n    volumes:\n      - data:/var/lib/postgresql\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB"]\n      interval: 15s\n      timeout: 5s\n      retries: 5\n    mem_limit: 512m',
      named: ["data"],
    },
];
export const TEMPLATES: ServiceTemplate[] = MAIN.map(build);
