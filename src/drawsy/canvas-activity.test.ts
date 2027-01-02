import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { canvasActivitySnapshot } from "./canvas-activity.js";
import { LocalConversationStore } from "./local-conversation-store.js";

test("canvas activity prioritizes input and clears canvases without inventing line totals", () => {
  const snapshot = canvasActivitySnapshot(["one", "empty"], [
    { id: "running", canvasId: "one", status: "running", updatedAt: 2 },
    { id: "question", canvasId: "one", status: "needs_input", updatedAt: 3 },
    { id: "failed", canvasId: "one", status: "failed", updatedAt: 4 },
    { id: "other", canvasId: "hidden", status: "running", updatedAt: 5 }
  ], 10);
  assert.deepEqual(snapshot.canvases[0], {
    canvasId: "one", running: 1, needsInput: 1, failed: 1, interrupted: 0, completed: 0,
    queued: 0, changes: null, updatedAt: 4, attention: { conversationId: "question" }
  });
  assert.equal(snapshot.canvases[1]?.running, 0);
  assert.equal(snapshot.canvases[1]?.changes, null);
  assert.equal(snapshot.updatedAt, 10);
});

test("saved activity survives reload, unfinished runs become interrupted and stay private", async (t) => {
  const stateDirectory = await mkdtemp(path.join(tmpdir(), "drawsy-companion-activity-"));
  t.after(() => rm(stateDirectory, { recursive: true, force: true }));
  const store = new LocalConversationStore({ stateDirectory });
  await store.upsert({
    id: "one", scope: "canvas", canvasId: "canvas", canvasName: "Canvas", engine: "codex",
    title: "Chat", createdAt: 1, updatedAt: 1, messageCount: 0, workspacePath: null
  });
  await store.recordRun("one", "needs_input");
  assert.equal((await store.canvasActivity(new Set(["canvas"])))[0]?.lastRun?.status, "needs_input");
  assert.deepEqual(await store.canvasActivity(new Set(["other"])), []);
  assert.equal("lastRun" in (await store.get("one"))!, false);
  assert.equal("lastRun" in (await store.list("canvas", "canvas"))[0]!, false);
  const restored = new LocalConversationStore({ stateDirectory });
  assert.equal((await restored.canvasActivity(new Set(["canvas"])))[0]?.lastRun?.status, "interrupted");
  await restored.recordRun("one", "completed");
  const completed = new LocalConversationStore({ stateDirectory });
  assert.equal((await completed.canvasActivity(new Set(["canvas"])))[0]?.lastRun?.status, "completed");
});

test("activity HTTP route validates scope, observes origin checks and returns metadata only", async (t) => {
  const { createDrawsyBridge } = await import("./bridge.js");
  const stateDirectory = await mkdtemp(path.join(tmpdir(), "drawsy-companion-activity-route-"));
  const previous = process.env.DRAWSY_LOCAL_STATE_DIR;
  process.env.DRAWSY_LOCAL_STATE_DIR = stateDirectory;
  t.after(async () => {
    if (previous === undefined) delete process.env.DRAWSY_LOCAL_STATE_DIR;
    else process.env.DRAWSY_LOCAL_STATE_DIR = previous;
    await rm(stateDirectory, { recursive: true, force: true });
  });
  const store = new LocalConversationStore({ stateDirectory });
  await store.upsert({
    id: "one", scope: "canvas", canvasId: "canvas", canvasName: "Private canvas", engine: "codex",
    title: "Private chat", createdAt: 1, updatedAt: 1, messageCount: 0, workspacePath: "/private/project"
  });
  await store.recordRun("one", "completed");
  const origin = "http://localhost:3001";
  const bridge = createDrawsyBridge({ port: 0, allowedOrigins: [origin] });
  await bridge.listen();
  t.after(() => bridge.close());
  const address = bridge.server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}/v1/canvas-activity`;
  assert.equal((await fetch(url + "?canvasId=canvas", { headers: { origin: "https://untrusted.example" } })).status, 403);
  assert.equal((await fetch(url, { headers: { origin } })).status, 400);
  const response = await fetch(url + "?canvasId=canvas&canvasId=empty", { headers: { origin } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const text = await response.text();
  assert.equal(text.includes("Private chat"), false);
  assert.equal(text.includes("/private/project"), false);
  const result = JSON.parse(text);
  assert.equal(result.canvases[0].completed, 1);
  assert.equal(result.canvases[1].completed, 0);
  assert.equal(result.canvases[0].changes, null);
});
