import { spawnSync } from "node:child_process";
import crossSpawn from "cross-spawn";
import { readdirSync, statSync, type Dirent } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";

const PROBE_TIMEOUT_MS = 3_000;
// Allow a cold launch for the one explicitly selected Windows executable.
// Do not multiply that allowance across every PATH candidate.
const WINDOWS_OVERRIDE_TIMEOUT_MS = 8_000;
const probeExecutable = process.platform === "win32" ? crossSpawn.sync : spawnSync;

export type ExecutableVersion = [number, number, number];

export type ResolvedExecutable = {
  path: string;
  version: ExecutableVersion;
};

type ResolveExecutableInput = {
  configured?: string;
  names: string[];
  parseVersion: (value: string) => ExecutableVersion | null;
};

export const pathEntries = (value: string | undefined) =>
  typeof value === "string"
    ? value
        .split(delimiter)
        .map(entry => entry.trim())
        .map(entry => process.platform === "win32" ? entry.replace(/^"(.*)"$/, "$1") : entry)
        .filter(Boolean)
    : [];

const readLoginShellPath = () => {
  if (process.platform === "win32") return [];

  const shell =
    process.env.SHELL?.trim() ||
    (process.platform === "darwin" ? "/bin/zsh" : "/bin/sh");
  const result = spawnSync(shell, ["-ilc", "/usr/bin/env"], {
    encoding: "utf8",
    timeout: PROBE_TIMEOUT_MS,
    windowsHide: true
  });
  if (result.error || result.status !== 0) return [];

  const output = typeof result.stdout === "string" ? result.stdout : "";
  const pathLine = output
    .split(/\r?\n/)
    .find((line) => line.startsWith("PATH="));
  return pathEntries(pathLine?.slice("PATH=".length));
};

export const executableSearchPath = () => {
  const entries = [
    ...pathEntries(process.env.PATH),
    ...pathEntries(process.env.Path)
  ];
  if (process.platform !== "win32") entries.push(...readLoginShellPath());
  return [...new Set(entries)];
};

export const executableEnvironment = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: executableSearchPath().join(delimiter)
});

const compareVersions = (
  left: ResolvedExecutable,
  right: ResolvedExecutable
) => {
  for (let index = 0; index < left.version.length; index += 1) {
    const difference = right.version[index]! - left.version[index]!;
    if (difference) return difference;
  }
  return 0;
};

// Windows: cross-spawn runs any probe it cannot resolve to a file through
// `cmd.exe /d /s /c`, so probing every PATH folder x name (nearly all missing)
// started ~650 cmd.exe + conhost per engine scan and froze Companion ~20 s.
// Used for every harness found by PATH search: Codex, OpenCode, Pi, Oh My Pi
// (resolveExecutable below) and DeepSeek (deepseek-binary.ts).
// Keep a candidate only if cross-spawn 7 (which 2 + isexe 2) would find a file
// for it; when a folder cannot be read, keep it and probe as before.
export const windowsRunnableCandidates = (candidates: string[]) => {
  const listings = new Map<string, Map<string, Dirent> | null | "unknown">();
  const extensions = (process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean);
  return candidates.filter((candidate) => {
    const folder = dirname(candidate);
    let listing = listings.get(folder);
    if (listing === undefined) {
      // cmd.exe would expand %VARS% that readdir cannot, so probe those as before.
      if (folder.includes("%")) listing = "unknown";
      else {
        try {
          listing = new Map(readdirSync(folder, { withFileTypes: true }).map((entry) => [entry.name.toLowerCase(), entry]));
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          // Missing folder: nothing in it can run. Any other error: probe as before.
          listing = code === "ENOENT" || code === "ENOTDIR" ? null : "unknown";
        }
      }
      listings.set(folder, listing);
    }
    if (listing === "unknown") return true;
    if (!listing) return false;
    const files = listing;
    const isFile = (fileName: string) => {
      const entry = files.get(fileName.toLowerCase());
      if (!entry) return false;
      if (entry.isFile()) return true;
      if (!entry.isSymbolicLink()) return false;
      // isexe follows links (e.g. WinGet's Links folder), so a link to a file counts.
      try {
        return statSync(join(folder, entry.name)).isFile();
      } catch {
        return false;
      }
    };
    // which.sync finds `name + PATHEXT ext`, or on its second attempt the bare file.
    const name = basename(candidate);
    return isFile(name) || extensions.some((extension) => isFile(name + extension));
  });
};

export const detectExecutable = ({
  configured,
  names,
  parseVersion
}: ResolveExecutableInput): ResolvedExecutable | null => {
  const configuredCandidate = configured?.trim();

  const searchPath = executableSearchPath();
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: searchPath.join(delimiter)
  };
  const candidates = configuredCandidate
    ? [configuredCandidate]
    : searchPath.flatMap(entry => names.map(name => join(entry, name)));

  const uniqueCandidates = [...new Set(candidates)];
  // Windows only: skip candidates that would just start a failing cmd.exe.
  const probedCandidates = !configuredCandidate && process.platform === "win32"
    ? windowsRunnableCandidates(uniqueCandidates)
    : uniqueCandidates;
  const timeout = process.platform === "win32" && configuredCandidate && /\.exe$/i.test(configuredCandidate)
    ? WINDOWS_OVERRIDE_TIMEOUT_MS
    : PROBE_TIMEOUT_MS;
  const resolved = probedCandidates.flatMap(
    (candidate): ResolvedExecutable[] => {
      const result = probeExecutable(candidate, ["--version"], {
        encoding: "utf8",
        timeout,
        windowsHide: true,
        env: environment
      });
      if (result.error || result.status !== 0) return [];
      const version = parseVersion(`${result.stdout}\n${result.stderr}`);
      return version ? [{ path: candidate, version }] : [];
    }
  );

  // The successful probe already supplied the version. Do not start the CLI again.
  return resolved.sort(compareVersions)[0] ?? null;
};

// Preserve unprobed overrides for callers launching an explicitly configured CLI.
export const resolveExecutable = (input: ResolveExecutableInput): string | null =>
  input.configured?.trim() || detectExecutable(input)?.path || null;
