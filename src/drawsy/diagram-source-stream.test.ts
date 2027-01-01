import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AcpAppServer } from "./acp-app-server.js";
import assert from "node:assert/strict";
import test from "node:test";
import { DiagramSourceStream } from "./diagram-source-stream.js";
import { MAX_DIAGRAM_SOURCE_BYTES, type BridgeEvent } from "./protocol.js";
import { OpenCodeAppServer } from "./opencode-app-server.js";
import { PiAppServer } from "./pi-app-server.js";
import { CodexAppServer } from "./codex-app-server.js";
import { DeepSeekAppServer } from "./deepseek-app-server.js";

test("Mermaid tool-input fragments stream decoded snapshots before submission", () => {
  const stream = new DiagramSourceStream();
  assert.equal(
    stream.update("call", "drawsy_render_diagram_code", ""),
    undefined
  );
  assert.deepEqual(
    stream.update(
      "call",
      "",
      '{"format":"mermaid","source":"flowchart TD\\nA[\\"Hello'
    ),
    {
      type: "diagram.source",
      data: {
        itemId: "call",
        source: 'flowchart TD\nA["Hello',
        status: "streaming",
      },
    }
  );
  assert.deepEqual(
    stream.update(
      "call",
      "",
      '\\"] --> B","operationId":"diagram"}',
      "streaming",
      true
    ),
    {
      type: "diagram.source",
      data: {
        itemId: "call",
        operationId: "diagram",
        source: 'flowchart TD\nA["Hello"] --> B',
        status: "streaming",
      },
    }
  );
  const submitted = {
    format: "mermaid",
    source: 'flowchart TD\nA["Hello"] --> B',
    operationId: "diagram",
  };
  assert.equal(
    stream.update("call", "", submitted, "submitted")?.type,
    "diagram.source"
  );
  assert.equal(stream.update("call", "", submitted, "submitted"), undefined);
});

test("Mermaid streaming waits for unfinished escapes and does not expose unrelated inputs", () => {
  const stream = new DiagramSourceStream();
  assert.equal(
    stream.update("secret", "shell", {
      source: "private input",
      token: "secret",
    }),
    undefined
  );
  assert.equal(
    stream.update("other", "render_diagram_code", {
      format: "svg",
      source: "private svg",
    }),
    undefined
  );
  const partial = stream.update(
    "call",
    "mcp__drawsy__render_diagram_code",
    '{"source":"A\\u2'
  );
  assert.deepEqual(partial, {
    type: "diagram.source",
    data: { itemId: "call", source: "A", status: "streaming" },
  });
  assert.deepEqual(stream.update("call", "", '192 B"}', "streaming", true), {
    type: "diagram.source",
    data: { itemId: "call", source: "A→ B", status: "streaming" },
  });
  assert.equal(
    stream.update("large", "render_diagram_code", {
      source: "x".repeat(MAX_DIAGRAM_SOURCE_BYTES + 1),
    }),
    undefined
  );
});

test("OpenCode v2 streams diagram source using the tool call id and final input snapshot", () => {
  const events: BridgeEvent[] = [];
  const server = Object.assign(Object.create(OpenCodeAppServer.prototype), {
    session: { runtimeProfile: "local" },
    openCodeSessionId: "session",
    turnActive: true,
    turnFailure: null,
    activeAssistantMessageId: "assistant",
    nativeToolNames: new Map(),
    nativeToolInputs: new Map(),
    emit: (event: BridgeEvent) => events.push(event),
  }) as unknown as { handleEvent(event: unknown): void };
  const send = (type: string, data: Record<string, unknown>) =>
    server.handleEvent({
      type,
      data: { sessionID: "session", id: "call", ...data },
    });
  send("session.tool.input.started", {
    name: "mcp__drawsy__render_diagram_code",
  });
  send("session.tool.input.delta", {
    delta: '{"format":"mermaid","source":"flowchart TD\\nA',
  });
  send("session.tool.input.delta", { delta: ' --> B"}' });
  send("session.tool.input.ended", {
    text: JSON.stringify({
      format: "mermaid",
      source: "flowchart TD\nA --> B",
    }),
  });
  send("session.tool.called", {
    input: { format: "mermaid", source: "flowchart TD\nA --> B" },
  });
  assert.deepEqual(
    events
      .filter((event) => event.type === "diagram.source")
      .map((event) => event.data),
    [
      { itemId: "call", source: "flowchart TD\nA", status: "streaming" },
      { itemId: "call", source: "flowchart TD\nA --> B", status: "streaming" },
      { itemId: "call", source: "flowchart TD\nA --> B", status: "submitted" },
    ]
  );
});

test("OpenCode v1 preserves source snapshots instead of discarding tool inputs", () => {
  const events: BridgeEvent[] = [];
  const server = Object.assign(Object.create(OpenCodeAppServer.prototype), {
    partKinds: new Map(),
    emit: (event: BridgeEvent) => events.push(event),
  }) as unknown as { handlePart(event: unknown): void };
  server.handlePart({
    id: "part",
    type: "tool",
    tool: "render_diagram_code",
    state: {
      status: "pending",
      input: {},
      raw: '{"format":"mermaid","source":"flowchart TD\\nA',
    },
  });
  server.handlePart({
    id: "part",
    type: "tool",
    tool: "render_diagram_code",
    state: {
      status: "running",
      input: { format: "mermaid", source: "flowchart TD\nA --> B" },
    },
  });
  assert.deepEqual(events[0], {
    type: "diagram.source",
    data: { itemId: "part", source: "flowchart TD\nA", status: "streaming" },
  });
  assert.equal(
    events.filter((event) => event.type === "diagram.source").length,
    2
  );
});

for (const engine of ["pi", "omp"]) {
  test(`${engine} streams parsed toolcall arguments without assistant-text duplication`, () => {
    const events: BridgeEvent[] = [];
    const server = Object.assign(Object.create(PiAppServer.prototype), {
      session: { engine },
      turnActive: true,
      emit: (event: BridgeEvent) => events.push(event),
    }) as unknown as { handleEvent(event: unknown): void };
    const call = {
      id: "call",
      name: "drawsy__render_diagram_code",
      arguments: { format: "mermaid", source: "flowchart TD\nA" },
    };
    server.handleEvent({
      type: "message_update",
      assistantMessageEvent: {
        type: "toolcall_delta",
        contentIndex: 0,
        partial: { content: [call] },
      },
    });
    server.handleEvent({
      type: "tool_execution_start",
      toolCallId: "call",
      toolName: call.name,
      args: { ...call.arguments, source: "flowchart TD\nA --> B" },
    });
    assert.deepEqual(
      events
        .filter((event) => event.type === "diagram.source")
        .map((event) => event.data),
      [
        { itemId: "call", source: "flowchart TD\nA", status: "streaming" },
        {
          itemId: "call",
          source: "flowchart TD\nA --> B",
          status: "submitted",
        },
      ]
    );
    assert.ok(!events.some((event) => event.type === "assistant.delta"));
  });
}

test("Codex exposes completed Mermaid arguments when its MCP tool starts", () => {
  const events: BridgeEvent[] = [];
  const server = Object.assign(Object.create(CodexAppServer.prototype), {
    threadId: "thread",
    subagentIds: new Set(),
    activeTools: new Map(),
    emit: (event: BridgeEvent) => events.push(event),
  }) as unknown as { handleLine(line: string): void };
  server.handleLine(
    JSON.stringify({
      method: "item/started",
      params: {
        threadId: "thread",
        item: {
          id: "call",
          type: "mcpToolCall",
          server: "drawsy",
          tool: "render_diagram_code",
          arguments: { format: "mermaid", source: "flowchart TD\nA --> B" },
        },
      },
    })
  );
  assert.deepEqual(
    events.filter((event) => event.type === "diagram.source"),
    [
      {
        type: "diagram.source",
        data: {
          itemId: "call",
          source: "flowchart TD\nA --> B",
          status: "submitted",
        },
      },
    ]
  );
});

test("DeepSeek exposes Mermaid input when the harness announces a tool call", () => {
  const events: BridgeEvent[] = [];
  const server = Object.assign(Object.create(DeepSeekAppServer.prototype), {
    session: { nativeSessionId: "session" },
    toolNames: new Map(),
    emit: (event: BridgeEvent) => events.push(event),
  }) as unknown as { handleNotification(method: string, data: unknown): void };
  server.handleNotification("session.event", {
    sessionId: "session",
    event: {
      type: "tool/call",
      data: {
        callId: "call",
        name: "render_diagram_code",
        arguments: { format: "mermaid", source: "flowchart TD\nA --> B" },
      },
    },
  });
  assert.deepEqual(
    events.filter((event) => event.type === "diagram.source"),
    [
      {
        type: "diagram.source",
        data: {
          itemId: "call",
          source: "flowchart TD\nA --> B",
          status: "submitted",
        },
      },
    ]
  );
});

test("ACP carries actual tool name and source snapshots even when its display title is friendly", async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "drawsy-acp-diagram-stream-")
  );
  const binary = path.join(root, "acp-fixture.mjs");
  const previous = process.env.DRAWSY_CLAUDE_ACP_BIN;
  const events: BridgeEvent[] = [];
  let server: AcpAppServer | undefined;
  try {
    await writeFile(
      binary,
      `#!${process.execPath}
import readline from "node:readline";
for await (const line of readline.createInterface({input:process.stdin})) {
  const request = JSON.parse(line);
  let result = {};
  if(request.method === "initialize") result = {protocolVersion:1,agentCapabilities:{}};
  if(request.method === "session/new") result = {sessionId:"fixture-session"};
  if(request.method === "session/prompt") {
    for(const update of [
      {sessionUpdate:"tool_call",toolCallId:"call",name:"mcp__drawsy__render_diagram_code",title:"Render diagram",status:"pending",rawInput:{}},
      {sessionUpdate:"tool_call_update",toolCallId:"call",title:"Render diagram",rawInput:{format:"mermaid",source:"flowchart TD\\nA --> B"}}
    ]) process.stdout.write(JSON.stringify({jsonrpc:"2.0",method:"session/update",params:{sessionId:"fixture-session",update}})+"\\n");
    result={stopReason:"end_turn"};
  }
  if(request.id !== undefined) process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:request.id,result})+"\\n");
}
`
    );
    await chmod(binary, 0o755);
    process.env.DRAWSY_CLAUDE_ACP_BIN = binary;
    server = await AcpAppServer.start(
      root,
      {
        id: "fixture",
        secret: "test",
        bridgeUrl: "http://127.0.0.1:1",
        surfaceKind: "canvas",
        workspaceMode: "selected",
        isolateProcessGroup: false,
        previewPort: null,
        engine: "claude",
        runtimePath: path.join(root, "runtime"),
        hasSavedMessages: false,
      },
      (event) => events.push(event)
    );
    await server.startTurn(
      "Draw A to B",
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      null,
      null,
      "fast"
    );
    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 3000;
      const timer = setInterval(() => {
        if (events.some((event) => event.type === "diagram.source")) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          reject(new Error("ACP source event did not arrive"));
        }
      }, 10);
    });
    assert.deepEqual(
      events.filter((event) => event.type === "diagram.source"),
      [
        {
          type: "diagram.source",
          data: {
            itemId: "call",
            source: "flowchart TD\nA --> B",
            status: "streaming",
          },
        },
      ]
    );
  } finally {
    await server?.close();
    if (previous === undefined) delete process.env.DRAWSY_CLAUDE_ACP_BIN;
    else process.env.DRAWSY_CLAUDE_ACP_BIN = previous;
    await rm(root, { recursive: true, force: true });
  }
});
