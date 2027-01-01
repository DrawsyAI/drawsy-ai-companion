import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AcpAppServer } from "./acp-app-server.js";
import { DRAWSY_LOCAL_MCP_NAME } from "./mcp-launcher.js";

test("Claude and Antigravity get the local canvas under its own name in new and resumed chats", async () => {
  const runtimePath = await mkdtemp(path.join(os.tmpdir(), "drawsy-acp-"));
  try {
    for (const [engine, resumed] of [["claude", false], ["antigravity", true]] as const) {
      await writeFile(path.join(runtimePath, "acp-session"), resumed ? "saved" : "");
      const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
      const server = Object.assign(Object.create(AcpAppServer.prototype), {
        cwd: runtimePath, history: [], config: [], models: {},
        session: { id: "session", secret: "secret", engine, bridgeUrl: "http://127.0.0.1:1", surfaceKind: "canvas", previewPort: null, runtimePath },
        rpc: {
          request: async (method: string, params: Record<string, unknown>) => {
            calls.push({ method, params });
            return method === "initialize"
              ? { protocolVersion: 1, agentCapabilities: { loadSession: true } }
              : { sessionId: "new" };
          }
        }
      }) as { initialize(): Promise<void> };
      await server.initialize();
      const call = calls.at(-1)!;
      assert.equal(call.method, resumed ? "session/load" : "session/new");
      const servers = call.params.mcpServers as Array<{ name: string; env: Array<{ name: string; value: string }> }>;
      assert.deepEqual(servers.map(({ name }) => name), [DRAWSY_LOCAL_MCP_NAME]);
      assert.notEqual(servers[0]!.name, "drawsy");
      assert.ok(servers[0]!.env.some(({ name, value }) => name === "DRAWSY_SESSION_ID" && value === "session"));
    }
  } finally {
    await rm(runtimePath, { recursive: true, force: true });
  }
});
