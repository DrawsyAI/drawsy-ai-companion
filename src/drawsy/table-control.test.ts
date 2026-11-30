import assert from "node:assert/strict";
import test from "node:test";
import { parseCanvasControlRequest } from "./protocol.js";

test("table gestures pass the native canvas control contract", () => {
  assert.deepEqual(parseCanvasControlRequest({ action: "set_tool", tool: "table" }), { action: "set_tool", tool: "table" });
  const drag = parseCanvasControlRequest({ action: "drag", tool: "table", start: [0, 0], end: [360, 120] });
  assert.equal(drag.action, "drag");
  assert.equal("tool" in drag && drag.tool, "table");
});
