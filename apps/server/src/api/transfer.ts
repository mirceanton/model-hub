import type { FastifyReply, FastifyRequest } from "fastify";
import {
  getTransferSigningKey,
  validateTransferToken,
  type TransferClaims,
  type TransferScope,
} from "../auth/transfer-token.js";
import type { Config } from "../config.js";

declare module "fastify" {
  interface FastifyContextConfig {
    signedTransfer?: boolean;
  }

  interface FastifyRequest {
    transfer: TransferClaims | null;
  }
}

export const TRANSFER_PREFIX = "/api/transfer/";
export const TRANSFER_PATHS = {
  download: `${TRANSFER_PREFIX}:id/download`,
  upload: `${TRANSFER_PREFIX}:id/upload`,
  create: `${TRANSFER_PREFIX}models`,
};

/** Route-local auth runs before Fastify parses or streams any upload body. */
export function authorizeTransfer(
  config: Config,
  op: TransferScope["op"],
) {
  const key = getTransferSigningKey(config);
  return async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header("Cache-Control", "no-store");
    reply.header("Referrer-Policy", "no-referrer");
    const { token, path } = request.query as { token?: unknown; path?: unknown };
    const modelId = Number((request.params as { id?: string } | undefined)?.id);
    if (
      !key ||
      (op !== "create" && (!Number.isSafeInteger(modelId) || modelId <= 0)) ||
      (op === "download" && typeof path !== "string")
    ) {
      return reply.code(401).send({ error: "invalid or expired transfer URL" });
    }

    const scope: TransferScope = op === "create"
      ? { op, modelId: null }
      : op === "upload"
        ? { op, modelId }
        : { op, modelId, path: path as string };
    const claims = validateTransferToken(key, token, scope);
    if (!claims) {
      return reply.code(401).send({ error: "invalid or expired transfer URL" });
    }
    request.transfer = claims;
  };
}
