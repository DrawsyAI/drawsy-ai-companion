import { spawnNativeCli } from "./native-cli.js";
import { resolvePiBinary } from "./pi-binary.js";
import { isRecord, type AgentMcpOption } from "./protocol.js";
import { executableEnvironment } from "./executable-resolver.js";

const FRESH_MS = 60_000;
const TIMEOUT_MS = 45_000;
/** Drawsy's own server, which every session already lists. */
const OURS = "drawsy";

/** "claude mcp list" prints one server to a line: its name, its address and a mark for its state. */
export const parseClaudeTools = (output: string): AgentMcpOption[] =>
  output.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^(.+?): .*? - (✓|✔|✘|✗|✖|!|⚠|⏸)\s*(.*)$/u);
    if (!match || match[1] === OURS) return [];
    const [, name, mark, detail] = match as unknown as [string, string, string, string];
    const authStatus = mark === "✓" || mark === "✔" ? "connected"
      : mark === "⏸" ? "disabled"
      : mark === "!" || mark === "⚠" || /needs authentication/i.test(detail) ? "needs-signin" : "failed";
    return [{ name, authStatus }];
  });

export const parsePiTools = (output: string): AgentMcpOption[] => {
  let value: unknown;
  try { value = JSON.parse(output); } catch { return []; }
  const servers = isRecord(value) && Array.isArray(value.servers) ? value.servers : [];
  return servers.flatMap((server) => !isRecord(server) || typeof server.name !== "string" || server.name === OURS ? [] : [{
    name: server.name,
    authStatus: server.enabled === false ? "disabled" : typeof server.state === "string" ? server.state : "unknown"
  }]);
};

const output = (binary: string, args: string[], cwd: string) => new Promise<string>((resolve, reject) => {
  const child = spawnNativeCli(binary, args, { cwd, env: executableEnvironment(), stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  let text = "";
  const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
  child.stdout?.on("data", (chunk: Buffer) => { if (text.length < 1024 * 1024) text += chunk.toString("utf8"); });
  child.once("error", (error) => { clearTimeout(timer); reject(error); });
  // \`pi mcp list\` exits 1 when one server fails, and the list is still right.
  child.once("close", () => { clearTimeout(timer); resolve(text); });
});

/**
 * The tool servers this person set up in the harness, as its own command lists them. Listing checks each one, which
 * takes seconds, so the last answer is given at once and a newer one is read behind it.
 */
export const harnessTools = (engine: "claude" | "pi", cwd: string) => {
  let known: AgentMcpOption[] | null = null;
  let readAt = 0;
  let reading = false;
  return (): AgentMcpOption[] => {
    if (!reading && Date.now() - readAt > FRESH_MS) {
      reading = true;
      void (async () => {
        try {
          known = engine === "claude"
            ? parseClaudeTools(await output(process.env.DRAWSY_CLAUDE_BIN?.trim() || "claude", ["mcp", "list"], cwd))
            : parsePiTools(await output(resolvePiBinary(), ["mcp", "list", "--json"], cwd));
        } catch {
          known ??= [];
        }
        readAt = Date.now();
        reading = false;
      })();
    }
    return known ?? [{ name: "Your tools", authStatus: "checking" }];
  };
};
