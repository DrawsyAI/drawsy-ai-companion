import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { claudeCodeEnvironment, claudeCodeExecutable } from "./claude-native.js";

test("Claude ACP selects the installed CLI and preserves an explicit executable", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawsy-native-claude-"));
  try {
    const executable = join(directory, process.platform === "win32" ? "claude.exe" : "claude");
    writeFileSync(executable, "fixture");
    chmodSync(executable, 0o755);
    const base = { PATH: directory, DRAWSY_TEST: "kept" };
    assert.equal(claudeCodeExecutable(base), executable);
    if (process.platform === "win32") assert.equal(claudeCodeExecutable({ PATH: `"${directory}"` }), executable);
    assert.deepEqual(claudeCodeEnvironment(base), { ...base, CLAUDE_CODE_EXECUTABLE: executable });
    assert.equal(claudeCodeExecutable({ ...base, CLAUDE_CODE_EXECUTABLE: "/explicit/claude" }), "/explicit/claude");
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("Claude discovery follows PATH order and native auto-update symlinks", { skip: process.platform === "win32" }, () => {
  const directory = mkdtempSync(join(tmpdir(), "drawsy-native-claude-"));
  try {
    const first = join(directory, "first");
    const second = join(directory, "second");
    mkdirSync(first); mkdirSync(second);
    const binary = join(directory, "claude-version");
    writeFileSync(binary, "fixture"); chmodSync(binary, 0o755);
    symlinkSync(binary, join(first, "claude"));
    writeFileSync(join(second, "claude"), "fixture"); chmodSync(join(second, "claude"), 0o755);
    assert.equal(claudeCodeExecutable({ PATH: [first, second].join(delimiter) }), join(first, "claude"));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("without a native installation Claude keeps the adapter's bundled runtime", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawsy-native-claude-"));
  const savedHome = process.env.HOME;
  const savedProfile = process.env.USERPROFILE;
  process.env.HOME = directory; process.env.USERPROFILE = directory;
  try {
    const base = { PATH: directory };
    assert.equal(claudeCodeExecutable(base), undefined);
    assert.equal(claudeCodeEnvironment(base), base);
  } finally {
    if (savedHome === undefined) delete process.env.HOME; else process.env.HOME = savedHome;
    if (savedProfile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = savedProfile;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("native Claude selection follows the installed adapter's declared minimum", { skip: process.platform === "win32" }, () => {
  const directory = mkdtempSync(join(tmpdir(), "drawsy-claude-minimum-"));
  const savedHome = process.env.HOME;
  process.env.HOME = directory;
  try {
    const adapterDirectory = join(directory, "node_modules", "@agentclientprotocol", "claude-agent-acp");
    mkdirSync(adapterDirectory, { recursive: true });
    const adapter = join(adapterDirectory, "index.js");
    writeFileSync(adapter, "");
    const metadata = join(adapterDirectory, "package.json");
    const manifest = {
      name: "@agentclientprotocol/claude-agent-acp", version: "1.0.0", type: "module",
      exports: { "./package.json": "./package.json" }, minimumClaudeCodeVersion: "4.7.2",
    };
    writeFileSync(metadata, JSON.stringify(manifest));
    const native = join(directory, "claude");
    const base = { PATH: directory };
    for (const [version, accepted] of [["4.7.1", false], ["4.7.2", true], ["4.8.0", true], ["5.0.0", true], ["unknown", false], ["4.7.2-beta.1", false]] as const) {
      writeFileSync(native, `#!/bin/sh\necho '${version} (Claude Code)'\n`);
      chmodSync(native, 0o755);
      assert.equal(claudeCodeExecutable(base, adapter), accepted ? native : undefined, version);
    }
    assert.equal(claudeCodeExecutable({ ...base, CLAUDE_CODE_EXECUTABLE: "/explicit/claude" }, adapter), "/explicit/claude");
    assert.equal(claudeCodeEnvironment(base, adapter), base, "An incompatible CLI leaves runtime selection to the adapter.");
    writeFileSync(metadata, JSON.stringify({ ...manifest, minimumClaudeCodeVersion: undefined }));
    assert.equal(claudeCodeExecutable(base, adapter), native, "Older adapter metadata preserves native preference.");
  } finally {
    if (savedHome === undefined) delete process.env.HOME; else process.env.HOME = savedHome;
    rmSync(directory, { recursive: true, force: true });
  }
});
