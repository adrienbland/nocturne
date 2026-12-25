import type { FastifyInstance } from "fastify";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const LEAST = 1400; // under one packet, nothing is won

/** Answers in JSON travel squeezed. Streams, files and what is already squeezed are left alone. */
export function squeezeAnswers(app: FastifyInstance) {
  app.addHook("onSend", async (req, reply, payload) => {
    if (typeof payload !== "string" || payload.length < LEAST || reply.hasHeader("content-encoding")) return payload;
    if (!String(reply.getHeader("content-type") ?? "").includes("json")) return payload;
    reply.header("vary", [reply.getHeader("vary"), "accept-encoding"].filter(Boolean).join(", "));
    const takes = String(req.headers["accept-encoding"] ?? "");
    const how = /\bbr\b/.test(takes) ? "br" : /\bgzip\b/.test(takes) ? "gzip" : null;
    if (!how) return payload;
    const out = how === "br" ? await br(payload, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : await gz(payload);
    reply.header("content-encoding", how).removeHeader("content-length");
    return out;
  });
}
