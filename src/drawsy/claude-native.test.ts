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
