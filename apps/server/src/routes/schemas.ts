/** Reusable JSON-schema fragments for Fastify route validation. */
export const statSchema = { type: "string", enum: ["arcana", "forge", "dominion", "vitality"] } as const;
export const titleSchema = { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" } as const;
export const noteSchema = { type: "string", maxLength: 500 } as const;
export const idParams = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "string", minLength: 1, maxLength: 64 } },
} as const;
