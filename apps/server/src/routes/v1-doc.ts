/** The description of /api/v1 in OpenAPI 3.1: for Shortcuts, n8n, Postman or a coding agent. */
type Prop = Record<string, unknown>;
const json = (properties: Record<string, Prop>, required: string[]) => ({ required: true, content: { "application/json": { schema: { type: "object", required, properties } } } });
const str = (description: string): Prop => ({ type: "string", description });
const query = (name: string, description: string) => ({ name, in: "query", required: false, description, schema: { type: "string" } });
const path = (name: string, description: string) => ({ name, in: "path", required: true, description, schema: { type: "string" } });

export function openapi(server: string) {
  const op = (scope: string, summary: string, more: object = {}) => ({
    summary,
    description: `Right needed: ${scope}.`,
    security: [{ key: [] }],
    responses: { "200": { description: "OK" }, "401": { description: "Unknown key" }, "403": { description: "This key lacks the right" }, "429": { description: "Too many requests" } },
    ...more,
  });
  return {
    openapi: "3.1.0",
    info: { title: "Nocturne", version: "1", description: "One key per device or program, each with only the rights it needs. 120 requests a minute per key." },
    servers: [{ url: server }],
    components: { securitySchemes: { key: { type: "http", scheme: "bearer", description: "A key made in Serveur, Accès (nct_…)." } } },
    paths: {
      "/api/v1/summary": { get: op("read", "The day in short: next class, deadline, money left, server, quick actions") },
      "/api/v1/actions": { get: op("read", "Quick actions that can be run") },
      "/api/v1/actions/{id}": { post: op("actions", "Run a quick action, by id or by name", { parameters: [path("id", "Id or name")] }) },
      "/api/v1/capture": { post: op("capture", "Keep a note in the vault", { requestBody: json({ text: str("The note, Markdown allowed"), title: str("Title of the file") }, ["text"]) }) },
      "/api/v1/events": {
        get: op("read", "The last events, newest first", { parameters: [query("since", "Only after this id"), query("type", "A type, or a family ending with a dot (container.)")] }),
        post: op("events", "Publish an event; rules can react to it", {
          requestBody: json({ type: str("family.name, in lower case"), title: str("One sentence"), level: { type: "string", enum: ["info", "success", "warn", "error"] }, data: { type: "object" } }, ["type", "title"]),
        }),
      },
      "/api/v1/containers": { get: op("server", "Containers and their state") },
      "/api/v1/containers/{name}": {
        post: op("server", "Start, stop or restart a container", { parameters: [path("name", "Name of the container")], requestBody: json({ action: { type: "string", enum: ["start", "stop", "restart"] } }, ["action"]) }),
      },
      "/api/v1/budget": { get: op("budget", "What is left this month, and the accounts (amounts in cents)") },
      "/api/v1/expenses": {
        post: op("budget", "Write down an expense of today; it is sorted into a category by itself", {
          requestBody: json({ amount: str("4,50 or 4.5"), label: str("Where, or what"), account: str("Name of the account; the first current account otherwise"), income: { type: "boolean", description: "Money received instead" }, note: str("A note") }, ["amount", "label"]),
        }),
      },
      "/api/v1/search": { get: op("search", "Search the whole hub", { parameters: [query("q", "Words")] }) },
      "/api/v1/lights": { get: op("lights", "What a keyboard shows, as server-sent events that never end: a picture (keys, base), a flash, a wave, or off") },
      "/api/v1/models": { get: op("models", "The models trained here: what each job is ready to do, and the small ones with their score") },
      "/api/v1/models/jobs/{job}": {
        post: op("models", "Ask the model that holds a job; { suggestion: null } when there is none or when it is not sure", {
          parameters: [path("job", "category, commit, capture, alert, ask, command, rule, receipt, english, sheet, quiz, name, review, reply, mail or file")],
          requestBody: json({ text: str("What most jobs read"), prompt: str("For ask"), diff: str("For commit and review"), label: str("For category"), cents: { type: "integer", description: "For category" }, type: str("For alert"), title: str("For alert") }, []),
        }),
      },
      "/api/v1/models/suggestions/{id}": {
        post: op("models", "Say what became of a suggestion; a correction becomes an example for the next version", {
          parameters: [path("id", "Id of the suggestion")],
          requestBody: json({ verdict: { type: "string", enum: ["kept", "corrected", "dismissed"] }, final: str("The right answer, when corrected") }, ["verdict"]),
        }),
      },
      "/api/v1/models/small/{id}": {
        get: op("models", "The last forecast, or the last odd moments", { parameters: [path("id", "Id of the model")] }),
        post: op("models", "The answer of a small model to a text", { parameters: [path("id", "Id of the model")], requestBody: json({ text: str("The text") }, ["text"]) }),
      },
      "/api/v1/share": {
        post: op("share", "Share a text or a file (50 MB) by secret link", {
          parameters: [query("name", "Name of the file"), query("hours", "Life of the link, 24 by default, 720 at most"), query("max", "Number of openings")],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["text"], properties: { text: str("The text") } } }, "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        }),
      },
    },
  };
}
