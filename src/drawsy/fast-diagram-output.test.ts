import assert from "node:assert/strict";
import test from "node:test";
import { FastDiagramOutput } from "./fast-diagram-output.js";
import type { BridgeEvent, CanvasDiagramCodeRequest } from "./protocol.js";

const placed = { elementIds: ["diagram"], elementCount: 1, bounds: { x: 0, y: 0, width: 100, height: 100 } };
const delta = (text: string, itemId = "source"): BridgeEvent => ({ type: "assistant.delta", data: { itemId, delta: text } });
const completed: BridgeEvent = { type: "turn.status", data: { status: "completed" } };
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function fixture(render: (request: CanvasDiagramCodeRequest) => Promise<unknown> = async () => placed) {
  const events: BridgeEvent[] = [];
  const requests: CanvasDiagramCodeRequest[] = [];
  const context = { turnId: "turn-one" as string | null, enabled: true };
  const output = new FastDiagramOutput(() => context, (event) => events.push(event), async (request) => { requests.push(request); return render(request); });
  return { output, events, requests, context };
}

test("Fast Mermaid streams onto canvas with one stable operation and waits for final placement", async () => {
  let finish!: (value: unknown) => void;
  const { output, events, requests } = fixture(() => new Promise((resolve) => { finish = resolve; }));
  for (const text of ["`", "``mer", "maid\nflowchart TD\nA", " --> B", "\n```"] ) assert.equal(output.handle(delta(text)), true);
  const snapshots = events.filter((event) => event.type === "diagram.source");
  assert.equal(snapshots.length, 3);
  assert.equal(snapshots[0]!.data.source, "flowchart TD\nA");
  assert.equal(snapshots[1]!.data.source, "flowchart TD\nA --> B");
  assert.equal(snapshots[2]!.data.status, "submitted");
  assert.equal(new Set(snapshots.map((event) => event.data.operationId)).size, 1);
  assert.ok(!events.some((event) => event.type.startsWith("assistant.")));
  assert.equal(output.handle(completed), true);
  assert.equal(output.handle(completed), true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.operationId, snapshots[0]!.data.operationId);
  assert.ok(!events.some((event) => event.type === "turn.status"));
  finish(placed); await tick();
  assert.deepEqual(events.at(-1), completed);
  assert.deepEqual(events.at(-2), { type: "assistant.final", data: { itemId: "source-placement", text: "Added the diagram to your canvas." } });
});

test("a complete non-streaming native response follows the same one-render path", async () => {
  const { output, events, requests } = fixture();
  assert.equal(output.handle({ type: "assistant.final", data: { itemId: "source", text: "```mermaid\nflowchart LR\nA --> B\n```" } }), true);
  output.handle(completed); await tick();
  assert.equal(requests.length, 1);
  assert.equal(events.at(-1)?.type, "turn.status");
});

test("normal text, artwork acknowledgements and disabled modes retain their native output", () => {
  const { output, events, requests, context } = fixture();
  assert.equal(output.handle(delta("Updated your existing diagram.")), false);
  assert.equal(output.handle(completed), false);
  assert.equal(requests.length, 0);
  assert.equal(events.length, 0);
  context.enabled = false;
  assert.equal(output.handle(delta("```mermaid\nA --> B")), false);
});

test("incomplete fences, invalid receipts and render failures never claim successful placement", async () => {
  for (const [source, result] of [
    ["```mermaid\nflowchart TD\nA --> B", placed],
    ["```mermaid\nflowchart TD\nA --> B\n```", { elementIds: [], elementCount: 0, bounds: {} }],
  ] as const) {
    const { output, events } = fixture(async () => result);
    output.handle(delta(source)); output.handle(completed); await tick();
    assert.ok(events.some((event) => event.type === "turn.status" && event.data.status === "failed"));
    assert.ok(!events.some((event) => event.type === "assistant.final"));
  }
  const { output, events } = fixture(async () => { throw new Error("Canvas is closed"); });
  output.handle(delta("```mermaid\nflowchart TD\nA --> B\n```")); output.handle(completed); await tick();
  assert.deepEqual(events.at(-1), { type: "turn.status", data: { status: "failed", error: "Canvas is closed" } });
});

test("cancellation or a new turn prevents a late renderer receipt completing the previous turn", async () => {
  for (const cancel of [true, false]) {
    let finish!: (value: unknown) => void;
    const { output, events, context } = fixture(() => new Promise((resolve) => { finish = resolve; }));
    output.handle(delta("```mermaid\nflowchart TD\nA --> B\n```")); output.handle(completed);
    if (cancel) output.handle({ type: "turn.status", data: { status: "interrupted" } });
    else context.turnId = "another-turn";
    finish(placed); await tick();
    assert.ok(!events.some((event) => event.type === "assistant.final" || event.type === "turn.status"));
  }
});

test("legacy render tools and a fresh next turn do not duplicate canvas work", async () => {
  const { output, requests, context } = fixture();
  output.usedRenderTool();
  assert.equal(output.handle(delta("```mermaid\nflowchart TD\nA --> B\n```")), false);
  assert.equal(output.handle(completed), false);
  assert.equal(requests.length, 0);
  context.turnId = "next-turn";
  assert.equal(output.handle(delta("```mermaid\nflowchart TD\nB --> C\n```")), true);
  output.handle(completed); await tick();
  assert.equal(requests.length, 1);
});

test("transport code stays out of current and marked restored history without hiding Simple Mermaid", async () => {
  const { output, context } = fixture();
  output.handle(delta("```mermaid\nflowchart TD\nA --> B\n```"));
  const messages = [
    {id:"source",role:"assistant",text:"```mermaid\nflowchart TD\nA --> B\n```"},
    {id:"simple",role:"assistant",text:"```mermaid\nflowchart TD\nX --> Y\n```"},
    {id:"old",role:"assistant",text:"```mermaid\n%% drawsy-live-canvas\nflowchart TD\nB --> C\n```"},
  ];
  assert.equal(output.visibleHistory(messages)[0]?.text,"Generated a canvas diagram.");
  assert.equal(output.visibleHistory(messages)[1]?.text,messages[1]?.text);
  assert.equal(output.visibleHistory(messages)[2]?.text,"Generated a canvas diagram.");
  assert.equal(output.snapshot()?.type,"diagram.source");
  context.turnId="next";
  assert.equal(output.snapshot(),undefined);
  output.handle(delta("Done.","other"));
  assert.equal(output.visibleHistory(messages)[0]?.text,"Generated a canvas diagram.");
});

test("multiple diagrams and oversized first chunks fail without leaking code or writing canvas", async () => {
  for (const source of [
    "```mermaid\nflowchart TD\nA --> B\n```\n```mermaid\nflowchart TD\nB --> C\n```",
    "```mermaid\n"+"A".repeat(270_000)+"\n```",
  ]) {
    const {output,events,requests}=fixture();
    assert.equal(output.handle(delta(source)),true);
    output.handle(completed);await tick();
    assert.equal(requests.length,0);
    assert.equal(events.at(-1)?.type,"turn.status");
    const last = events.at(-1);
    assert.ok(last?.type === "turn.status");
    assert.equal(last.data.status,"failed");
    assert.ok(!events.some(event=>event.type.startsWith("assistant.")));
  }
});

test("brief narration and a fence split across chunks still stream only Mermaid to the canvas", async () => {
  const {output,events,requests}=fixture();
  assert.equal(output.handle(delta("I will draw the pipeline.\n")),false);
  assert.equal(output.handle(delta("``")),true);
  assert.equal(output.handle(delta("`mermaid\n%% drawsy-live-canvas\nflowchart TD\nA")),true);
  assert.equal(output.handle(delta(" --> B\n```")),true);
  output.handle(completed);await tick();
  const sources=events.filter(event=>event.type==="diagram.source");
  assert.equal(sources[0]?.data.source,"flowchart TD\nA");
  assert.equal(requests[0]?.source,"flowchart TD\nA --> B");
  assert.ok(!events.some(event=>event.type==="assistant.delta" && event.data.delta.includes("```")));
});

test("failed or interrupted generation never renders on a late completed event or leaks late source", async () => {
  for (const status of ["failed", "interrupted"]) {
    const {output,requests,context}=fixture();
    output.handle(delta("```mermaid\nflowchart TD\nA --> B\n```"));
    assert.equal(output.handle({type:"turn.status",data:{status}}),false);
    assert.equal(output.handle(completed),true);
    await tick();assert.equal(requests.length,0);
    context.turnId=null;
    assert.equal(output.handle(delta("late diagram transport")),true);
    assert.equal(output.handle({type:"assistant.final",data:{itemId:"source",text:"late diagram transport"}}),true);
  }
});



test("a legacy tool render does not leak its already streamed source on native final replay", () => {
  const { output, events, requests } = fixture();
  const text = "```mermaid\nflowchart TD\nA --> B\n```";
  output.handle(delta(text));
  output.usedRenderTool();
  assert.equal(output.handle({ type: "assistant.final", data: { itemId: "source", text } }), true);
  assert.equal(output.handle(delta("Added the diagram.", "acknowledgement")), false);
  assert.equal(output.handle(completed), false);
  assert.equal(requests.length, 0);
  assert.ok(!events.some(event => event.type.startsWith("assistant.")));
});
