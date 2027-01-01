import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { detectExecutable, windowsRunnableCandidates } from "./executable-resolver.js";

test("discovery reuses a single successful probe under a quoted Windows PATH", {
  skip: process.platform !== "win32"
}, () => {
  const original = process.env.PATH;
  let calls = 0;
  try {
    process.env.PATH = '"' + path.dirname(process.execPath) + '"';
    const detected = detectExecutable({
      names: [path.basename(process.execPath)],
      parseVersion: () => { calls++; return [1, 2, 3]; }
    });
    assert.equal(detected?.path, process.execPath);
    assert.equal(calls, 1);
  } finally {
    if (original === undefined) delete process.env.PATH;
    else process.env.PATH = original;
  }
});

test("Windows skips only candidates cross-spawn could not run, keeping order", {
  skip: process.platform !== "win32"
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "drawsy-runnable-"));
  const npm = path.join(root, "npm");
  const dotted = path.join(root, ".bun", "bin");
  const missing = path.join(root, "missing");
  try {
    await mkdir(npm, { recursive: true });
    await mkdir(dotted, { recursive: true });
    await writeFile(path.join(npm, "codex.cmd"), "@echo off\r\n");
    await writeFile(path.join(dotted, "codex"), "#!/bin/sh\n");
    const candidates = [npm, dotted, missing].flatMap((folder) =>
      ["codex.cmd", "codex.exe", "codex"].map((name) => path.join(folder, name))
    );
    assert.deepEqual(windowsRunnableCandidates(candidates), [
      path.join(npm, "codex.cmd"),
      // cross-spawn resolves `npm\codex` to codex.cmd through PATHEXT, so it can run.
      path.join(npm, "codex"),
      // A bare file with no PATHEXT sibling is still probed, as cross-spawn would run it.
      path.join(dotted, "codex")
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Windows probes native executables in paths containing spaces and shell characters", {
  skip: process.platform !== "win32"
}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "drawsy executable & test "));
  const executable = path.join(root, "node runtime.exe");
  try {
    await copyFile(process.execPath, executable);
    const detected = detectExecutable({
      configured: executable,
      names: [],
      parseVersion: (text) => {
        const match = /^v(\d+)\.(\d+)\.(\d+)/.exec(text);
        return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
      }
    });
    assert.equal(detected?.path, executable);
    assert.equal(detected?.version.join("."), process.versions.node);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
