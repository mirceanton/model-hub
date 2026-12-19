import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Thumbnails launch the Chromium bundled in the Playwright base image. The
// `playwright` npm package only finds it when both are the same release: a
// mismatch fails every launch with "Executable doesn't exist at
// /ms-playwright/chromium_headless_shell-<rev>". Renovate groups the two
// updates; this guards against them drifting apart anyway.
describe("playwright version", () => {
  it("matches the Playwright base image in the Dockerfile", async () => {
    const dockerfile = await readFile(new URL("../../../../Dockerfile", import.meta.url), "utf8");
    const image = /^ARG PLAYWRIGHT_IMAGE=mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-/m.exec(dockerfile);
    expect(image, "PLAYWRIGHT_IMAGE arg not found in Dockerfile").not.toBeNull();

    const require = createRequire(import.meta.url);
    const { version } = require("playwright/package.json") as { version: string };

    expect(version).toBe(image![1]);
  });
});
