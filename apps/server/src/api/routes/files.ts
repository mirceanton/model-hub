import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Config } from "../../config.js";
import type { DbClient } from "../../db/client.js";
import { files as filesTable } from "../../db/schema.js";
import { getActiveModel } from "../../lib/model-lookup.js";
import { errorResponseSchema } from "../schemas.js";
import { authorizeTransfer, TRANSFER_PATHS } from "../transfer.js";

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  stl: "model/stl",
  "3mf": "model/3mf",
  obj: "model/obj",
  // .step/.stp are the same ISO-10303-21 CAD format (the shorter extension is
  // common in the CAD world), so both are served as model/step.
  step: "model/step",
  stp: "model/step",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  sc: "application/octet-stream",
  md: "text/markdown; charset=utf-8",
};

/**
 * Streams raw file bytes for the viewer/thumbnail renderer, and for the web
 * app's Attachments tab (image gallery, inline PDF preview) and download
 * links. Only serves files already indexed in the `files` table — never
 * arbitrary paths.
 */
export function registerFileRoutes(app: FastifyInstance, db: DbClient, config?: Config): void {
  app.get<{ Params: { id: string; "*": string } }>(
    "/api/models/:id/files/*",
    {
      schema: {
        tags: ["files"],
        summary: "Download one raw file",
        description:
          "Streams the raw bytes of one indexed file. The `*` wildcard is the file's path " +
          "relative to the model directory.",
        response: {
          200: {
            description: "Raw file bytes.",
            content: { "*/*": { schema: { type: "string", format: "binary" } } },
          },
          400: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => downloadFile(db, Number(request.params.id), request.params["*"], reply),
  );
  if (config?.mcpEnabled) {
    app.get(TRANSFER_PATHS.download, {
      exposeHeadRoute: false,
      config: { signedTransfer: true },
      schema: { hide: true },
      onRequest: authorizeTransfer(config, "download"),
    }, async (request, reply) => {
      const claims = request.transfer;
      if (claims?.op !== "download") {
        return reply.code(401).send({ error: "invalid or expired transfer URL" });
      }
      return downloadFile(db, claims.modelId, claims.path, reply);
    });
  }
}

async function downloadFile(db: DbClient, id: number, relativePath: string, reply: FastifyReply) {
  if (!Number.isInteger(id)) {
    return reply.code(400).send({ error: "invalid model id" });
  }

  const model = getActiveModel(db, id);
  if (!model) {
    return reply.code(404).send({ error: "model not found" });
  }

  const fileRow = db
    .select()
    .from(filesTable)
    .where(and(eq(filesTable.modelId, id), eq(filesTable.relativePath, relativePath)))
    .get();
  if (!fileRow) {
    return reply.code(404).send({ error: "file not found" });
  }

  const modelRoot = resolve(model.path);
  const absolutePath = resolve(modelRoot, relativePath);
  if (absolutePath !== modelRoot && !absolutePath.startsWith(modelRoot + sep)) {
    return reply.code(400).send({ error: "invalid path" });
  }

  // The cache can lag reality (e.g. a model directory has just gone missing).
  const exists = await stat(absolutePath)
    .then(() => true)
    .catch(() => false);
  if (!exists) {
    return reply.code(404).send({ error: "file no longer exists on disk" });
  }

  reply.header("Content-Type", CONTENT_TYPE_BY_EXTENSION[fileRow.extension] ?? "application/octet-stream");
  reply.header("Content-Length", fileRow.sizeBytes);
  if (!reply.hasHeader("Cache-Control")) reply.header("Cache-Control", "no-cache");
  return reply.send(createReadStream(absolutePath));
}
