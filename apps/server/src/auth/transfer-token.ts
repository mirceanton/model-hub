import { createHmac, timingSafeEqual } from "node:crypto";
import type { UserRole } from "@model-hub/shared";
import { z } from "zod";
import type { Config } from "../config.js";
import { isUserRole, roleSatisfies } from "../lib/roles.js";

export const TRANSFER_TTL_MS = 5 * 60 * 1000;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const HMAC_CONTEXT = "model-hub:transfer:v1:";

const subjectSchema = z.object({
  sub: z.number().int().positive(),
  role: z.custom<UserRole>(isUserRole),
  exp: z.number().int().positive(),
});

const claimsSchema = z.discriminatedUnion("op", [
  subjectSchema.extend({ op: z.literal("download"), modelId: z.number().int().positive(), path: z.string().min(1) }),
  subjectSchema.extend({ op: z.literal("upload"), modelId: z.number().int().positive(), message: z.string().optional() }),
  subjectSchema.extend({ op: z.literal("create"), modelId: z.null() }),
]);

export type TransferClaims = z.infer<typeof claimsSchema>;
export type TransferScope =
  | { op: "download"; modelId: number; path: string }
  | { op: "upload"; modelId: number }
  | { op: "create"; modelId: null };
export type TransferGrant = TransferScope | { op: "upload"; modelId: number; message?: string };

export const TRANSFER_MIN_ROLE = {
  download: "viewer",
  upload: "editor",
  create: "editor",
} as const satisfies Record<TransferScope["op"], UserRole>;

export function getTransferSigningKey(config: Config): string | null {
  return config.transferSigningKey ?? config.sessionSecret;
}

function sign(key: string, payload: string): string {
  // Domain-separate these signatures from session cookies if both use SESSION_SECRET.
  return createHmac("sha256", key).update(HMAC_CONTEXT).update(payload).digest("base64url");
}

export function mintTransferToken(
  key: string,
  grant: TransferGrant,
  user: { id: number; role: UserRole },
  now = Date.now(),
): { token: string; expiresAt: number } {
  if (!roleSatisfies(user.role, TRANSFER_MIN_ROLE[grant.op])) {
    throw new Error("user role does not allow this transfer");
  }
  const expiresAt = now + TRANSFER_TTL_MS;
  const claims: TransferClaims = { ...grant, sub: user.id, role: user.role, exp: expiresAt };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return { token: `${payload}.${sign(key, payload)}`, expiresAt };
}

export function validateTransferToken(
  key: string,
  token: unknown,
  scope: TransferScope,
  now = Date.now(),
): TransferClaims | null {
  if (typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || !BASE64URL.test(payload) || !BASE64URL.test(signature)) {
    return null;
  }
  const expected = sign(key, payload);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = claimsSchema.safeParse(decoded);
  if (!parsed.success) return null;
  const claims = parsed.data;
  if (
    claims.exp <= now ||
    claims.op !== scope.op ||
    claims.modelId !== scope.modelId ||
    (scope.op === "download" && (claims.op !== "download" || claims.path !== scope.path)) ||
    !roleSatisfies(claims.role, TRANSFER_MIN_ROLE[claims.op])
  ) {
    return null;
  }
  return claims;
}
