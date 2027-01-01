import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const MAX_PATHS = 20_000;
const SKIPPED = new Set(["node_modules", ".git", ".drawsy", ".next", "dist", "build", ".venv", "target"]);

/** Where a name in this folder really is, or null when it would leave the folder. */
export const safePath = (folder: string, name: string) => {
  const parts = name.split("/");
  if (!name || name.includes("\0") || path.isAbsolute(name) || parts.some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) return null;
  const full = path.join(folder, ...parts);
  try {
    const root = realpathSync(folder);
    const parent = realpathSync(path.dirname(full));
    if (parent !== root && !parent.startsWith(root + path.sep)) return null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
  }
  return full;
};

/** Every file worth opening by name. Git knows which ones are only build output; without Git the usual folders are skipped. */
export const listPaths = async (root: string) => {
  try {
    const list = async (...which: string[]) => (await run("git", ["-c", "core.quotepath=off", "ls-files", ...which, "-z"], { cwd: root, maxBuffer: 32 * 1024 * 1024, timeout: 20_000 })).stdout.split("\0").filter(Boolean);
    const [known, deleted] = await Promise.all([list("-co", "--exclude-standard"), list("-d")]);
    const gone = new Set(deleted);
    const paths = [...new Set(known)].filter((name) => !gone.has(name)).sort();
    return { paths: paths.slice(0, MAX_PATHS), truncated: paths.length > MAX_PATHS };
  } catch {
    const paths: string[] = [];
    const folders = [""];
    for (const folder of folders) {
      for (const entry of await readdir(path.join(root, folder), { withFileTypes: true }).catch(() => [])) {
        const name = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isDirectory() && !SKIPPED.has(entry.name)) folders.push(name);
        else if (entry.isFile()) paths.push(name);
        if (paths.length >= MAX_PATHS) return { paths: paths.sort(), truncated: true };
      }
    }
    return { paths: paths.sort(), truncated: false };
  }
};
