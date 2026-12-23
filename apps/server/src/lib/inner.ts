import type { FastifyRequest } from "fastify";
import { randomBytes } from "node:crypto";

/** Lets the server call its own read routes, and the few writes below, without a session; new at each start, never leaves the process. */
export const INNER = "x-nocturne-inner";
export const innerToken = randomBytes(32).toString("hex");
const WRITES = ["/api/budget/operations"];
export const isInner = (req: FastifyRequest) => req.headers[INNER] === innerToken && (req.method === "GET" || (req.method === "POST" && WRITES.includes(req.url)));
