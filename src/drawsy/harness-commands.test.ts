import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { AcpAppServer } from "./acp-app-server.js";
import type { AcpEngine } from "./acp-binary.js";
import { OpenCodeAppServer } from "./opencode-app-server.js";
import { PiAppServer } from "./pi-app-server.js";
import type { BridgeEvent } from "./protocol.js";

// A stand-in ACP harness that writes down every prompt and setting it gets.
const harness = (log: string) => `#!${process.execPath}
if (process.argv.includes("--version") || process.argv.includes("--help")) { console.log("1"); process.exit(0); }
const fs = require("node:fs");
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
const update = (update) => send({ method: "session/update", params: { sessionId: "s", update } });
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") return send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  if (m.method === "session/new") {
    send({ id: m.id, result: { sessionId: "s",
      modes: { currentModeId: "ask", availableModes: [{ id: "ask", name: "Ask" }, { id: "plan", name: "Plan", description: "Plan first" }] },
      configOptions: [{ id: "fast", name: "Fast mode", type: "select", currentValue: "off", options: [{ value: "on", name: "On" }, { value: "off", name: "Off" }] }] } });
    return setTimeout(() => update({ sessionUpdate: "available_commands_update", availableCommands: [
      { name: "review", description: "Review it", input: { hint: "what" } }, { name: "quiet", description: "Says nothing" }] }), 30);
  }
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ method: m.method, params: m.params }) + "\\n");
  if (m.method === "session/prompt") return send({ id: m.id, result: { stopReason: "end_turn" } });
  if (m.method === "session/set_config_option") return send({ id: m.id, result: { configOptions: [{ id: "fast", name: "Fast mode", type: "select", currentValue: m.params.value, options: [{ value: "on", name: "On" }, { value: "off", name: "Off" }] }] } });
  send({ id: m.id, result: {} });
});
`;

const engines: Array<[AcpEngine, string]> = [["claude", "DRAWSY_CLAUDE_ACP_BIN"], ["antigravity", "DRAWSY_AGY_BIN"]];
for (const [engine, override] of engines) {
  test(`${engine} offers its own commands and settings, and gets commands and files as it reads them`, { skip: process.platform === "win32" }, async () => {
    const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "drawsy-commands-")));
    const [log, binary] = [path.join(root, "log"), path.join(root, "harness.cjs")];
    await writeFile(binary, harness(log));
    await chmod(binary, 0o755);
    const saved = process.env[override];
    process.env[override] = binary;
    const events: BridgeEvent[] = [];
    let ended = () => {};
    const server = await AcpAppServer.start(root, {
      id: "x", secret: "x", bridgeUrl: "http://127.0.0.1:1", surfaceKind: "neutral", workspaceMode: "selected",
      isolateProcessGroup: false, previewPort: null, engine, runtimePath: path.join(root, "run"), hasSavedMessages: false
    }, (event) => {
      events.push(event);
      if (event.type === "turn.status") ended();
    });
    const turn = async (...args: Parameters<AcpAppServer["startTurn"]>) => {
      const end = new Promise<void>((resolve) => { ended = resolve; });
      await server.startTurn(...args);
      await end;
      const calls = (await readFile(log, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
      return calls.at(-1).params.prompt as Array<Record<string, string>>;
    };
    try {
      const controls = await server.getControls();
      assert.deepEqual(controls.commands, [
        { name: "review", description: "Review it", hint: "what" }, { name: "quiet", description: "Says nothing" }
      ]);
      assert.deepEqual(controls.options?.map(({ id, value }) => [id, value]), [["mode", "ask"], ["fast", "off"]]);

      const command = await turn("the login page", { skills: [], plugins: [], command: "review" });
      assert.equal(command.at(-1)!.text, "/review the login page");
      assert.equal(command.length, engine === "claude" ? 2 : 1);
      const said = events.find((event) => event.type === "assistant.final");
      assert.match(said?.type === "assistant.final" ? said.data.text : "", /`\/review` finished/);

      const file = path.join(root, "docs", "a b.txt");
      await mkdir(path.dirname(file));
      const [text, link] = await turn("/not a command", { skills: [], plugins: [], files: [file] });
      // Words that only look like a command stay ordinary words.
      assert.ok(!text!.text!.startsWith("/"));
      assert.deepEqual(link, { type: "resource_link", uri: pathToFileURL(file).href, name: "docs/a b.txt" });

      const after = await server.updateSettings({ option: { id: "mode", value: "plan" } });
      assert.equal(after.controls.options?.[0]?.value, "plan");
      assert.equal((await server.updateSettings({ option: { id: "fast", value: "on" } })).controls.options?.[1]?.value, "on");
      await assert.rejects(server.updateSettings({ option: { id: "mode", value: "nope" } }), /not available/);
    } finally {
      if (saved === undefined) delete process.env[override]; else process.env[override] = saved;
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  });
}

test("Pi and OMP skills keep a plain name unless something else has it", async () => {
  const listed = [
    { name: "mcp", description: "Servers" }, { name: "skill:mcp", description: "A skill" }, { name: "skill:pdf", description: "PDF" }
  ];
  const asked: string[] = [];
  const server = Object.create(PiAppServer.prototype) as unknown as {
    session: { engine: string }; rpc: unknown;
    readCommands(): Promise<Array<{ name: string; native: string }>>;
    nativeCommand(name: string): Promise<string>;
  };
  server.rpc = { request: async (type: string) => { asked.push(type); return { commands: listed }; } };
  server.session = { engine: "pi" };
  assert.deepEqual((await server.readCommands()).map(({ name, native }) => [name, native]), [
    ["mcp", "mcp"], ["skill:mcp", "skill:mcp"], ["pdf", "skill:pdf"], ["compact", "compact"]
  ]);
  assert.equal(await server.nativeCommand("pdf"), "skill:pdf");
  await assert.rejects(server.nativeCommand("gone"), /not available/);
  server.session = { engine: "omp" };
  await server.readCommands();
  assert.equal(asked.at(-1), "get_available_commands");
});

test("OpenCode waits for its models when it answers before they are there", async () => {
  const model = { providerId: "p", modelId: "m", isDefault: true };
  const answers = [[], [], [model]];
  let asked = 0;
  const server = Object.assign(Object.create(OpenCodeAppServer.prototype), {
    availableModels: async () => answers[asked++]
  }) as unknown as { firstModels(): Promise<unknown[]> };
  assert.deepEqual(await server.firstModels(), [model]);
  assert.equal(asked, 3);
});
