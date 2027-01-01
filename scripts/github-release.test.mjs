import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { releaseNotes, waitForPublicPackage } from "./github-release.mjs";

const archive = Buffer.from("tested npm package");
const expected = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
const manifest = {
  name: "@drawsy/companion", version: "0.1.43",
  dist: { integrity: expected, tarball: "https://registry.npmjs.org/@drawsy/companion/-/companion-0.1.43.tgz" },
};

test("release waits for both npm metadata and the matching archive", async () => {
  const responses = [
    new Response(null, { status: 404 }), Response.json(manifest),
    new Response(null, { status: 404 }), Response.json(manifest), new Response(archive),
  ];
  let pauses = 0;
  await waitForPublicPackage("0.1.43", expected, {
    fetchPackage: async () => { assert(responses.length); return responses.shift(); },
    pause: async () => { pauses++; }, attempts: 3,
  });
  assert.equal(pauses, 2);
  assert.equal(responses.length, 0);
});

test("release refuses an npm version with different integrity", async () => {
  await assert.rejects(waitForPublicPackage("0.1.43", "different", {
    fetchPackage: async () => Response.json(manifest),
  }), /differs from the tested tarball/);
});

test("release checks downloaded bytes as well as registry metadata", async () => {
  const responses = [Response.json(manifest), new Response("different archive")];
  await assert.rejects(waitForPublicPackage("0.1.43", expected, {
    fetchPackage: async () => responses.shift(),
  }), /Expected values to be strictly equal/);
});

test("registry errors fail explicitly instead of appearing as npm processing", async () => {
  await assert.rejects(waitForPublicPackage("0.1.43", expected, {
    fetchPackage: async () => new Response(null, { status: 403 }),
  }), /HTTP 403/);
});

test("release stops waiting when npm does not make the package available", async () => {
  await assert.rejects(waitForPublicPackage("0.1.43", expected, {
    fetchPackage: async () => new Response(null, { status: 404 }),
    pause: async () => {}, attempts: 2,
  }), /do not republish/);
});

test("release notes link the exact npm version and source", () => {
  const source = "a".repeat(40);
  const notes = releaseNotes("0.1.43", "DrawsyAI/drawsy-ai-companion", source);
  assert.match(notes, /https:\/\/www.npmjs.com\/package\/@drawsy\/companion\/v\/0\.1\.43/);
  assert.match(notes, /npx --yes --package @drawsy\/companion@0.1.43 drawsy-companion serve/);
  assert(notes.includes(`/blob/${source}/docs/cli-install.md`));
});
