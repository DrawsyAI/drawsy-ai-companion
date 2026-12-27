import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { scanEngines } from "../app/discovery.js";
import { readLocalEngineStatus } from "./engine-status.js";

test("Windows desktop discovery matches the CLI with mixed-case Path and agent overrides", {
  skip: process.platform !== "win32"
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "drawsy-scan-"));
  const saved = new Map<string, string | undefined>();
  function set(key: string, value?: string) {
    saved.set(key, process.env[key]);
    delete process.env[key];
    if (value !== undefined) process.env[key] = value;
  }
  try {
    set("Path", '"' + dir + '"');
    set("DRAWSY_AGY_BIN");
    set("DRAWSY_CLAUDE_ACP_BIN");
    for (const id of ["OPENCODE", "OMP", "PI", "DEEPSEEK"]) {
      set("DRAWSY_" + id + "_BIN", join(dir, "missing.exe"));
    }
    set("Drawsy_Codex_Bin", join(dir, "custom.cmd"));
    for (const name of ["agy", "claude-agent-acp", "custom"]) {
      await writeFile(join(dir, name + ".cmd"), "@echo off\r\necho codex-cli 1.2.3\r\n");
    }
    const expected = readLocalEngineStatus();
    assert.deepEqual(expected.filter(e => e.installed).map(e => e.id), ["codex", "antigravity", "claude"]);
    assert.equal(expected.find(e => e.id === "claude")?.path, join(dir, "claude-agent-acp.cmd"));
    assert.deepEqual(await scanEngines(new AbortController().signal), expected);
  } finally {
    for (const [key, previous] of saved) {
      delete process.env[key];
      if (previous !== undefined) process.env[key] = previous;
    }
    await rm(dir, { recursive: true, force: true });
  }
});
