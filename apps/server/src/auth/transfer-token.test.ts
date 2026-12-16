import { describe, expect, it } from "vitest";
import { mintTransferToken, TRANSFER_TTL_MS, validateTransferToken, type TransferScope } from "./transfer-token.js";

const KEY = "unit-test-key".repeat(4);
const NOW = 1_800_000_000_000;
const USER = { id: 17, role: "editor" } as const;
const DOWNLOAD = { op: "download", modelId: 42, path: "parts/arm #1.stl" } as const;

describe("transfer tokens", () => {
  it.each<TransferScope>([
    DOWNLOAD,
    { op: "upload", modelId: 42 },
    { op: "create", modelId: null },
  ])("mints and validates a scoped $op token", (scope) => {
    const { token, expiresAt } = mintTransferToken(KEY, scope, USER, NOW);
    expect(expiresAt).toBe(NOW + TRANSFER_TTL_MS);
    expect(validateTransferToken(KEY, token, scope, expiresAt - 1)).toEqual({
      ...scope, sub: USER.id, role: USER.role, exp: expiresAt,
    });
  });

  it("rejects at expiration", () => {
    const { token, expiresAt } = mintTransferToken(KEY, DOWNLOAD, USER, NOW);
    expect(validateTransferToken(KEY, token, DOWNLOAD, expiresAt)).toBeNull();
  });

  it("rejects tampered payloads and signatures and tokens from a different key", () => {
    const { token } = mintTransferToken(KEY, DOWNLOAD, USER, NOW);
    const [payload, signature] = token.split(".");
    const tamperedPayload = Buffer.from(JSON.stringify({ ...DOWNLOAD, role: "admin", exp: NOW + 100 })).toString("base64url");
    const tamperedSignature = `${signature![0] === "A" ? "B" : "A"}${signature!.slice(1)}`;

    expect(validateTransferToken(KEY, `${tamperedPayload}.${signature}`, DOWNLOAD, NOW)).toBeNull();
    expect(validateTransferToken(KEY, `${payload}.${tamperedSignature}`, DOWNLOAD, NOW)).toBeNull();
    expect(validateTransferToken("different-test-key", token, DOWNLOAD, NOW)).toBeNull();
  });

  it("rejects mismatched operations, model IDs and file paths", () => {
    const { token } = mintTransferToken(KEY, DOWNLOAD, USER, NOW);
    expect(validateTransferToken(KEY, token, { op: "upload", modelId: DOWNLOAD.modelId }, NOW)).toBeNull();
    expect(validateTransferToken(KEY, token, { ...DOWNLOAD, modelId: 43 }, NOW)).toBeNull();
    expect(validateTransferToken(KEY, token, { ...DOWNLOAD, path: "other.stl" }, NOW)).toBeNull();
  });
});
