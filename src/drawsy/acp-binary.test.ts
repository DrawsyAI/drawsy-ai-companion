import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { acpEnvironment, readAcpStatus } from "./acp-binary.js";

test("Companion discovers Claude from the login shell when the GUI PATH is incomplete", { skip: process.platform === "win32" }, () => {
  const directory = mkdtempSync(join(tmpdir(), "drawsy-gui-claude-"));
  const saved = { PATH: process.env.PATH, SHELL: process.env.SHELL, DRAWSY_CLAUDE_ACP_BIN: process.env.DRAWSY_CLAUDE_ACP_BIN,
    CLAUDE_CODE_EXECUTABLE: process.env.CLAUDE_CODE_EXECUTABLE };
  const executable = (name: string, body: string) => {
    const file = join(directory, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`); chmodSync(file, 0o755);
    return file;
  };
  try {
    const adapter = executable("claude-agent-acp", "echo 0.120.1");
    const native = executable("claude", "echo '2.1.325 (Claude Code)'");
    process.env.PATH = "/usr/bin:/bin";
    process.env.SHELL = executable("login-shell", `echo 'PATH=${directory}:/usr/bin:/bin'`);
    delete process.env.DRAWSY_CLAUDE_ACP_BIN;
    delete process.env.CLAUDE_CODE_EXECUTABLE;
    const found = readAcpStatus("claude");
    assert.equal(found.path, adapter);
    assert.equal("version" in found ? found.version : undefined, "0.120.1");
    assert.equal(acpEnvironment("claude").CLAUDE_CODE_EXECUTABLE, native);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
