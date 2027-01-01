import assert from "node:assert/strict";
import test from "node:test";
import { CodexAppServer, codexSubagentUpdates, drawsyMcpServerConfig, getDeveloperInstructions } from "./codex-app-server.js";

test("local Codex rejects access controls without changing its native settings", async () => {
  const server = Object.assign(Object.create(CodexAppServer.prototype), {
    threadId: "thread-1",
    agentMetadata: { model: "model" },
    turnActive: false
  }) as CodexAppServer;
  for (const settings of [{ accessMode: "readOnly" as const }, { internetEnabled: false }]) {
    await assert.rejects(server.updateSettings(settings), /native full-access settings/i);
  }
});

test("local harness Draw mode uses canvas control without a browser requirement", () => {
  const instructions = getDeveloperInstructions("canvas", null, "private", "draw", true);
  assert.match(instructions, /control_canvas/);
  assert.doesNotMatch(instructions, /external-Chrome|enable internet|bypassing the sandbox|files elsewhere on the device are available/);
});

test("Codex agent activity follows the child rather than the collaboration call", () => {
  assert.deepEqual(codexSubagentUpdates({
    type: "collabAgentToolCall", tool: "spawnAgent", status: "completed",
    receiverThreadIds: ["child"], prompt: "Trace the rendering flow", agentsStates: {}
  }), [{ id: "child", status: "running", task: "Trace the rendering flow" }]);
  assert.deepEqual(codexSubagentUpdates({
    type: "collabAgentToolCall", tool: "wait", receiverThreadIds: ["child", "peer"],
    agentsStates: { child: { status: "completed", message: "Found it" }, peer: { status: "running" } }
  }), [{ id: "child", status: "completed", detail: "Found it" }, { id: "peer", status: "running" }]);
  assert.deepEqual(codexSubagentUpdates({
    type: "subAgentActivity", kind: "started", agentThreadId: "child",
    agentPath: "/root/research", model: "worker-model", reasoningEffort: "high"
  }), [{ id: "child", status: "running", label: "research", model: "worker-model", reasoningEffort: "high" }]);
  assert.deepEqual(codexSubagentUpdates({
    type: "subAgentActivity", kind: "interrupted", agentThreadId: "child", agentPath: "/root/research"
  }), [{ id: "child", status: "interrupted", label: "research" }]);
});

test("a user's own drawsy MCP never mixes with the companion's local one", () => {
  const local = { command: "node", args: ["mcp.js"], enabled: true };
  assert.deepEqual(drawsyMcpServerConfig({ other: { command: "x" } }, local), {
    name: "drawsy", config: { "mcp_servers.drawsy": local }
  });
  const hosted = { drawsy: { url: "https://mcp.drawsyai.com/mcp" } };
  assert.deepEqual(drawsyMcpServerConfig(hosted, local), {
    name: "drawsy_canvas",
    config: { "mcp_servers.drawsy.enabled": false, "mcp_servers.drawsy_canvas": local }
  });
  assert.equal(drawsyMcpServerConfig({ ...hosted, drawsy_canvas: {} }, local).name, "drawsy_canvas_2");
});

test("every harness is told which Drawsy connection draws on the open surface", () => {
  for (const mode of ["fast", "draw", "auto"] as const) {
    assert.match(getDeveloperInstructions("canvas", null, "private", mode), /drawsy_canvas is the one attached to this Drawsy surface/);
  }
});

const codexSettingsPeer = (settingsError?: { code: number; message: string }) => {
  const requests: Array<{ method: string; params: Record<string, unknown> }> = [];
  const controls = {
    models: ["old", "new"].map((model) => ({ model, efforts: [{ id: "low" }, { id: "high" }] })),
    skills: [], plugins: [], mcpServers: [], apiKeyProviders: [],
    options: [
      { id: "speed", choices: [{ value: "standard" }, { value: "fast" }] },
      { id: "mode", choices: [{ value: "default" }, { value: "plan" }] }
    ]
  };
  const server = Object.assign(Object.create(CodexAppServer.prototype), {
    threadId: "existing-thread", folderPath: process.cwd(),
    session: { surfaceKind: "canvas", workspaceMode: "private", previewPort: null },
    agentMetadata: { model: "old", modelProvider: "provider", reasoningEffort: "low", serviceTier: null },
    turnActive: false, collaborationMode: "default", threadSettingsSupported: null, legacyCollaborationMode: false,
    pending: new Map(), nextId: 1, closed: false, emit: () => {},
    getControls: async () => controls, lastControls: controls,
    process: { exitCode: null, stdin: { writable: true, write: (line: string, callback: () => void) => {
      const request = JSON.parse(line);
      requests.push(request);
      const response = request.method === "thread/settings/update" && settingsError
        ? { id: request.id, error: settingsError }
        : { id: request.id, result: request.method === "turn/start" ? { turn: { id: "turn" } } : {} };
      queueMicrotask(() => server.handleLine(JSON.stringify(response)));
      callback();
      return true;
    } } }
  });
  return { server, requests };
};

test("Codex uses native settings updates when the runtime supports them", async () => {
  const { server, requests } = codexSettingsPeer();
  await server.updateSettings({ model: "new", effort: "high" });
  await server.startTurn("Draw a tree");
  assert.equal(server.threadSettingsSupported, true);
  assert.equal(server.metadata.model, "new");
  assert.deepEqual(requests.map((request) => request.method), ["thread/settings/update", "turn/start"]);
  assert.equal(requests[0]!.params.threadId, "existing-thread");
  assert.equal(requests[0]!.params.model, "new");
  assert.equal(requests[0]!.params.effort, "high");
  assert.equal(Object.hasOwn(requests[1]!.params, "model"), false);
});

test("Codex applies settings on the next turn when native settings updates are unavailable", async () => {
  const { server, requests } = codexSettingsPeer({ code: -32601, message: "Method not found" });
  await server.updateSettings({ model: "new", effort: "high" });
  await server.updateSettings({ option: { id: "speed", value: "fast" } });
  await server.startTurn("Draw a tree");
  assert.equal(server.threadSettingsSupported, false);
  assert.deepEqual(requests.map((request) => request.method), ["thread/settings/update", "turn/start"]);
  assert.equal(requests[1]!.params.threadId, "existing-thread");
  assert.equal(requests[1]!.params.model, "new");
  assert.equal(requests[1]!.params.effort, "high");
  assert.equal(requests[1]!.params.serviceTier, "fast");
  assert.deepEqual(server.metadata, { model: "new", modelProvider: "provider", reasoningEffort: "high", serviceTier: "fast" });
});

test("Codex preserves native settings failures instead of treating them as missing capabilities", async () => {
  const { server, requests } = codexSettingsPeer({ code: -32602, message: "Invalid model selection" });
  await assert.rejects(server.updateSettings({ model: "new" }), /Invalid model selection/);
  assert.equal(server.metadata.model, "old");
  assert.equal(server.threadSettingsSupported, null);
  assert.deepEqual(requests.map((request) => request.method), ["thread/settings/update"]);
});

test("Codex applies advertised collaboration modes through legacy turn defaults", async () => {
  const { server, requests } = codexSettingsPeer({ code: -32601, message: "Method not found" });
  await server.updateSettings({ option: { id: "mode", value: "plan" } });
  await server.startTurn("Draw a tree");
  assert.deepEqual(requests[1]!.params.collaborationMode, {
    mode: "plan", settings: { model: "old", reasoning_effort: "low", developer_instructions: null }
  });
  server.turnActive = false;
  await server.updateSettings({ option: { id: "mode", value: "default" } });
  await server.startTurn("Draw a tree");
  assert.equal((requests[2]!.params.collaborationMode as { mode: string }).mode, "default");
});

test("Codex recognizes the native unknown-variant response for an unavailable settings method", async () => {
  const { server, requests } = codexSettingsPeer({
    code: -32600, message: "Invalid request: unknown variant `thread/settings/update`, expected one of `turn/start`"
  });
  await server.updateSettings({ model: "new", effort: "high" });
  await server.startTurn("Draw a tree");
  assert.equal(server.threadSettingsSupported, false);
  assert.equal(requests[1]!.params.model, "new");
  assert.equal(requests[1]!.params.effort, "high");
});

test("Codex preserves invalid-request errors unrelated to the settings method capability", async () => {
  const { server } = codexSettingsPeer({ code: -32600, message: "invalid thread id" });
  await assert.rejects(server.updateSettings({ model: "new" }), /invalid thread id/);
  assert.equal(server.threadSettingsSupported, null);
  assert.equal(server.metadata.model, "old");
});
