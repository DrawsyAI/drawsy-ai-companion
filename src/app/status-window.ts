import type { AgentEngine } from "../drawsy/protocol.js";
import type { LocalEngineStatus } from "../drawsy/engine-status.js";

export const DRAWSY_URL = "https://drawsyai.com";

const agents = {
  codex: ["Codex", "Codex CLI", "https://learn.chatgpt.com/docs/codex/cli"],
  opencode: ["OpenCode", "OpenCode", "https://opencode.ai/docs/#install"],
  claude: ["Claude Code", "Claude Code (ACP)", "https://github.com/agentclientprotocol/claude-agent-acp"],
  antigravity: ["Antigravity", "Antigravity CLI", "https://antigravity.google/docs/cli/acp/"],
  deepseek: ["DeepSeek", "DeepSeek Harness", "https://www.deepseek.com/harness/en/"],
  omp: ["Oh My Pi", "Oh My Pi", "https://github.com/can1357/oh-my-pi"],
  pi: ["Pi", "Pi", "https://docs.pi.dev/latest/quickstart"]
} as const satisfies Record<AgentEngine, readonly [string, string, string]>;

export const agentIds = Object.keys(agents) as AgentEngine[];
export const guideFor = (id: unknown) => {
  const key = agentIds.find(agent => agent === id);
  return key && agents[key][2];
};

export type Status = {
  bridge: "starting" | "offline" | "running";
  scan: "checking" | "complete" | "timeout" | "failed";
  engines: LocalEngineStatus[];
  connected: AgentEngine[];
  hasConnected: boolean;
  page: "home" | "agents" | "sparx" | "connecting" | "waiting";
  error?: string;
};

export type StatusView = {
  title: string;
  description: string;
  spinner?: string;
  primary?: "open" | "agents" | "scan" | "restart" | "web";
  footer?: "all" | "retry" | "back" | "browser" | "web" | "agents";
  connected?: boolean;
  error?: string;
  agents?: { id: AgentEngine; name: string; installed: boolean; version?: string }[];
};

export function statusView(state: Status): StatusView {
  const { bridge, scan, page, connected, engines } = state;
  if (bridge === "offline") return {
    title: "Companion is offline",
    description: "Check whether another copy of Companion is running, then try again.",
    primary: "restart", footer: "web"
  };
  if (page === "agents") {
    const rows = agentIds.map(id => {
      const engine = engines.find(item => item.id === id);
      return { id, name: agents[id][1], installed: !!engine?.installed, version: engine?.version };
    });
    const any = rows.some(row => row.installed);
    return {
      title: any ? "Local agents" : "Choose one agent",
      description: any ? "Choose a detected agent in your canvas." : "Follow its setup guide, sign in, then click **Check again**.",
      agents: rows.sort((a, b) => Number(b.installed) - Number(a.installed)),
      footer: "agents"
    };
  }
  if (page === "sparx") return {
    title: "Use Sparx online",
    description: "In your canvas, click **Drawsy AI**. Open the agent menu at the top and choose **Sparx**.",
    primary: "web", footer: "back"
  };
  if (connected.length) return {
    title: "Connected to Drawsy AI",
    description: connected.length === 1
      ? `Your canvas is using **${agents[connected[0]!][0]}**. You can close this window.`
      : `Connected agents: **${connected.map(id => agents[id][0]).join(", ")}**. You can close this window.`,
    connected: true, footer: scan === "complete" ? "all" : undefined
  };
  if (page === "connecting") return {
    title: "In your browser",
    description: "Click **Drawsy AI** in your canvas. Choose a local agent and a folder if asked.",
    spinner: "Connecting to Drawsy AI…", footer: "browser"
  };
  if (page === "waiting") return {
    title: "Still waiting…",
    description: "In your canvas, open **Drawsy AI** and check that a local agent is selected.",
    primary: "open", footer: "back"
  };
  if (bridge === "starting" || scan === "checking") return {
    title: "Welcome to Drawsy AI",
    description: "Companion connects your canvas to AI tools on this computer.",
    spinner: bridge === "starting" ? "Starting Companion…" : "Checking for local agents…"
  };
  if (scan !== "complete") return {
    title: scan === "timeout" ? "Agent check timed out" : "Agent check failed",
    description: "We couldn’t check your tools. They may still be installed.",
    primary: "scan", footer: "web"
  };
  const found = engines.filter(engine => engine.installed).map(engine => agents[engine.id][0]);
  if (!found.length) return {
    title: "No local agents found",
    description: "Set up an agent to work with your files, or use Sparx online without installing anything.",
    primary: "agents", footer: "retry"
  };
  if (state.hasConnected) return {
    title: "Disconnected",
    description: "Companion is still running. Open **Drawsy AI** in your canvas to reconnect.",
    primary: "open", footer: "all"
  };
  const summary = found.length === agentIds.length ? "All seven agents"
    : found.length > 2 ? `${found.length} local agents`
    : found.map(name => `**${name}**`).join(" and ");
  return {
    title: "Ready for Drawsy AI",
    description: `${summary} detected. ${found.length === 1 ? "Open the AI panel in your canvas." : "Choose one in your canvas."}`,
    primary: "open", footer: "all"
  };
}
