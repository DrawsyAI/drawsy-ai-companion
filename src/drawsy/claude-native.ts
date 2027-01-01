import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** Use the person's Claude Code installation, rather than an adapter's older bundled copy. */
export const claudeCodeExecutable = (base: NodeJS.ProcessEnv = process.env): string | undefined => {
  if (base.CLAUDE_CODE_EXECUTABLE?.trim()) return base.CLAUDE_CODE_EXECUTABLE;
  const directories = [...(base.PATH ?? "").split(delimiter).filter(Boolean), join(homedir(), ".local", "bin")];
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  for (const directory of new Set(directories)) {
    const candidate = join(directory, name);
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch { /* Keep the adapter's bundled CLI when no native installation is available. */ }
  }
  return undefined;
};

export const claudeCodeEnvironment = (base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => {
  const executable = claudeCodeExecutable(base);
  return executable ? { ...base, CLAUDE_CODE_EXECUTABLE: executable } : base;
};
