import type { FastifyRequest } from "fastify";
import { randomBytes } from "node:crypto";

/** Lets the server call its own read routes without a session; new at each start, never leaves the process. */
export const INNER = "x-nocturne-inner";
export const innerToken = randomBytes(32).toString("hex");
export const isInner = (req: FastifyRequest) => req.method === "GET" && req.headers[INNER] === innerToken;
