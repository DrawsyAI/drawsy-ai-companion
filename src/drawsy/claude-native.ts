import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { spawnNativeCliSync } from "./native-cli.js";
import { homedir } from "node:os";
import { pathEntries } from "./executable-resolver.js";
import { join } from "node:path";

const versionParts = (version: string): [number, number, number] | undefined => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
};

const adapterMinimum = (adapterExecutable?: string): string | undefined => {
  if (!adapterExecutable) return undefined;
  try {
    const require = createRequire(realpathSync(adapterExecutable));
    const manifest = JSON.parse(readFileSync(require.resolve("@agentclientprotocol/claude-agent-acp/package.json"), "utf8"));
    return typeof manifest.minimumClaudeCodeVersion === "string" ? manifest.minimumClaudeCodeVersion : undefined;
  } catch { return undefined; }
};

const supportsMinimum = (candidate: string, minimum: string, base: NodeJS.ProcessEnv): boolean => {
  const required = versionParts(minimum);
  if (!required) return false;
  const result = spawnNativeCliSync(candidate, ["--version"], {
    encoding: "utf8", timeout: 2000, windowsHide: true, env: base,
  });
  if (result.error || result.status !== 0) return false;
  const match = `${result.stdout}\n${result.stderr}`.match(/\b(\d+\.\d+\.\d+)(?![-\w.])/);
  const actual = match?.[1] ? versionParts(match[1]) : undefined;
  if (!actual) return false;
  for (const index of [0, 1, 2] as const) {
    if (actual[index] !== required[index]) return actual[index] > required[index];
  }
  return true;
};

/** Use the person's Claude Code installation, rather than an adapter's older bundled copy. */
export const claudeCodeExecutable = (base: NodeJS.ProcessEnv = process.env, adapterExecutable?: string): string | undefined => {
  if (base.CLAUDE_CODE_EXECUTABLE?.trim()) return base.CLAUDE_CODE_EXECUTABLE;
  const minimum = adapterMinimum(adapterExecutable);
  const directories = [...pathEntries(base.PATH), ...pathEntries(base.Path), join(homedir(), ".local", "bin")];
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  for (const directory of new Set(directories)) {
    const candidate = join(directory, name);
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      if (!minimum || supportsMinimum(candidate, minimum, base)) return candidate;
    } catch { /* Keep the adapter's bundled CLI when no native installation is available. */ }
  }
  return undefined;
};

export const claudeCodeEnvironment = (base: NodeJS.ProcessEnv = process.env, adapterExecutable?: string): NodeJS.ProcessEnv => {
  const executable = claudeCodeExecutable(base, adapterExecutable);
  return executable ? { ...base, CLAUDE_CODE_EXECUTABLE: executable } : base;
};
