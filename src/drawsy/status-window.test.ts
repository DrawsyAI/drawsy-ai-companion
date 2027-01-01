import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { agentIds, guideFor, statusView, type Status } from "../app/status-window.js";

const base: Status = {
  bridge: "running", scan: "complete", connected: [], hasConnected: false, page: "home",
  engines: agentIds.map(id => ({ id, name: id, installed: false, path: "private/bin" }))
};

test("only a completed empty scan offers agent installation", () => {
  assert.match(statusView({ ...base, bridge: "starting" }).spinner!, /Starting/);
  assert.match(statusView({ ...base, scan: "checking" }).spinner!, /Checking/);
  assert.equal(statusView({ ...base, bridge: "offline" }).primary, "restart");
  for (const scan of ["timeout", "failed"] as const) {
    assert.equal(statusView({ ...base, scan }).primary, "scan");
  }
  assert.equal(statusView(base).primary, "agents");
  assert.equal(statusView({ ...base, page: "sparx" }).primary, "web");
});

test("only the last local disconnect replaces Ready and a new session clears it", () => {
  const engines = base.engines.map(e => ({ ...e, installed: e.id === "codex" }));
  const state: Status = { ...base, engines };
  assert.equal(statusView(state).title, "Ready for Drawsy AI");
  state.hasConnected = true;
  state.connected = ["codex", "pi"];
  assert.equal(statusView(state).connected, true);
  state.connected = ["codex"];
  assert.equal(statusView(state).connected, true);
  state.connected = [];
  assert.equal(statusView(state).title, "Disconnected");
  assert.equal(statusView(state).primary, "open");
  assert.equal(statusView({ ...state, page: "agents" }).agents?.length, 7);
  assert.equal(statusView({ ...state, bridge: "offline" }).primary, "restart");
  assert.equal(statusView({ ...state, engines: [] }).primary, "agents");
  state.page = "connecting";
  assert.match(statusView(state).spinner!, /Connecting/);
  state.connected = ["codex"];
  assert.equal(statusView(state).connected, true);
});

test("the directory only lists agents Companion can detect locally", () => {
  assert.deepEqual([...agentIds].sort(), ["antigravity", "claude", "codex", "deepseek", "omp", "opencode", "pi"]);
  const directory = statusView({ ...base, page: "agents" });
  assert.equal(directory.title, "Choose one agent");
  assert.match(directory.description, /sign in.*Check again/);
  assert.deepEqual(directory.agents?.map(agent => agent.id), agentIds);
  assert.doesNotMatch(JSON.stringify(directory), /cursor|grok|sparx/i);
  for (const id of ["cursor", "grok", "sparx"]) assert.equal(guideFor(id), undefined);
  assert.match(statusView(base).description, /Sparx/);
});

test("all seven local agents have artwork, fixed setup destinations and detected states", () => {
  assert.equal(agentIds.length, 7);
  for (const id of agentIds) {
    assert.match(guideFor(id)!, /^https:\/\//);
    assert.ok(existsSync("build/status/" + id + ".svg") || existsSync("build/status/" + id + ".png"));
    const engines = base.engines.map(e => ({ ...e, installed: e.id === id }));
    const home = statusView({ ...base, engines });
    assert.equal(home.primary, "open");
    assert.equal(home.connected, undefined);
    const details = statusView({ ...base, engines, page: "agents" });
    assert.equal(details.title, "Local agents");
    assert.equal(details.agents?.length, 7);
    assert.equal(details.agents?.[0]?.id, id);
    assert.doesNotMatch(JSON.stringify(details), /private\/bin/);
  }
  for (const value of ["__proto__", "https://example.com", null, ["codex"]]) {
    assert.equal(guideFor(value), undefined);
  }
});

test("opening the browser and waiting never imply an active session", () => {
  for (const page of ["connecting", "waiting"] as const) {
    assert.equal(statusView({ ...base, page }).connected, undefined);
    const active = statusView({ ...base, page, connected: ["codex"] });
    assert.equal(active.connected, true);
    assert.match(active.description, /Codex/);
  }
  const multiple = statusView({ ...base, connected: ["pi", "omp"] });
  assert.match(multiple.description, /Pi, Oh My Pi/);
  assert.equal(statusView({ ...base, connected: ["codex"], page: "agents" }).agents?.length, 7);
});
