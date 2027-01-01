import { createHash } from "node:crypto";
import { MAX_DIAGRAM_SOURCE_BYTES, isRecord, type BridgeEvent, type CanvasDiagramCodeRequest } from "./protocol.js";

export const FAST_CANVAS_STREAM_MARKER = "%% drawsy-live-canvas";

/** Keep generated transport code out of visible history, while native context remains unchanged. */
export const visibleFastDiagramHistory = <T extends { role: string; text: string }>(messages: T[]): T[] =>
  messages.map((message) => message.role === "assistant" && /(?:^|\r?\n)[ \t]*```mermaid[^\S\r\n]*\r?\n%% drawsy-live-canvas(?:\r?\n|$)/i.test(message.text)
    ? { ...message, text: "Generated a canvas diagram." }
    : message);

type Context = { turnId: string | null; enabled: boolean };
type Message = { text: string; mode: "undecided" | "text" | "diagram"; forwarded?: number };

/** Fast diagrams use the native assistant text stream, which every harness can expose. */
export class FastDiagramOutput {
  private turnId: string | null = null;
  private messages = new Map<string, Message>();
  private consumedMessages = new Set<string>();
  private diagram: { itemId: string; operationId: string; source: string; complete: boolean } | null = null;
  private finishing = false;
  private cancelled = false;
  private toolRendered = false;
  private failure: string | undefined;

  constructor(
    private readonly context: () => Context,
    private readonly emit: (event: BridgeEvent) => void,
    private readonly render: (request: CanvasDiagramCodeRequest) => Promise<unknown>
  ) {}

  /** A legacy tool-based render owns its own receipt and must never be duplicated. */
  usedRenderTool() { this.prepare(); this.toolRendered = true; }

  handle(event: BridgeEvent): boolean {
    const context = this.prepare();
    if (!context.enabled || !context.turnId) {
      return (event.type === "assistant.delta" || event.type === "assistant.final") && this.consumedMessages.has(event.data.itemId);
    }
    if (event.type === "error" || (event.type === "turn.status" && event.data.status !== "inProgress" && event.data.status !== "completed")) {
      this.cancelled = true;
      return false;
    }
    if (this.cancelled && ((event.type === "turn.status" && event.data.status === "completed") || event.type === "assistant.delta" || event.type === "assistant.final")) return true;
    if (event.type === "turn.status" && event.data.status === "completed" && this.diagram && !this.toolRendered) {
      if (!this.finishing) {
        this.finishing = true;
        void this.finish(event);
      }
      return true;
    }
    if ((event.type !== "assistant.delta" && event.type !== "assistant.final")) return false;
    if (this.finishing) return true;
    if (this.toolRendered) return this.consumedMessages.has(event.data.itemId);
    const itemId = event.data.itemId;
    const previous = this.messages.get(itemId) ?? { text: "", mode: "undecided" as const };
    const text = event.type === "assistant.delta" ? previous.text + event.data.delta : event.data.text;
    const opening = /(?:^|\r?\n)[ \t]*```mermaid[^\S\r\n]*\r?\n/i.exec(text);
    if (Buffer.byteLength(text, "utf8") > MAX_DIAGRAM_SOURCE_BYTES + 4096) {
      if (!opening && previous.mode !== "diagram") return false;
      this.failure = "The generated Mermaid exceeds the diagram source limit.";
      this.diagram ??= { itemId, operationId: this.operationId(itemId), source: "", complete: false };
      return true;
    }
    if (!opening) {
      const lineStart = text.lastIndexOf("\n") + 1;
      const trailing = text.slice(lineStart).trimStart();
      const possibleFence = !trailing || "```mermaid".startsWith(trailing.toLowerCase()) || /^```mermaid[^\S\r\n]*\r?$/i.test(trailing);
      const safe = event.type === "assistant.final" || !possibleFence ? text : text.slice(0, lineStart);
      const forwarded = previous.forwarded ?? 0;
      this.messages.set(itemId, { text, mode: "text", forwarded: safe.length });
      if (event.type === "assistant.final") return false;
      if (safe.length === text.length && forwarded === previous.text.length) return false;
      if (safe.length > forwarded) this.emit({ type: "assistant.delta", data: { itemId, delta: safe.slice(forwarded) } });
      return true;
    }
    const narration = text.slice(0, opening.index);
    if (narration.length > (previous.forwarded ?? 0)) {
      this.emit({ type: "assistant.delta", data: { itemId, delta: narration.slice(previous.forwarded ?? 0) } });
    }
    if (this.diagram && this.diagram.itemId !== itemId) {
      this.failure = "Fast Mode generated more than one Mermaid block. Try one diagram at a time.";
      return true;
    }
    const body = text.slice(opening.index + opening[0].length).replace(/^%% drawsy-live-canvas\r?\n/, "");
    const closing = /(?:^|\r?\n)```[^\S\r\n]*(?:\r?\n|$)/.exec(body);
    if (closing && /```mermaid(?:\s|$)/i.test(body.slice(closing.index + closing[0].length))) {
      this.failure = "Fast Mode generated more than one Mermaid block. Try one diagram at a time.";
    }
    const source = closing ? body.slice(0, closing.index).trimEnd() : body;
    const operationId = this.operationId(itemId);
    const changed = this.diagram?.source !== source || (closing !== null && !this.diagram.complete);
    this.diagram = { itemId, operationId, source, complete: closing !== null };
    this.messages.set(itemId, { text, mode: "diagram", forwarded: narration.length });
    this.consumedMessages.add(itemId);
    if (changed && source) this.emit({ type: "diagram.source", data: { itemId, operationId, source, status: closing ? "submitted" : "streaming" } });
    return true;
  }

  private async finish(terminal: Extract<BridgeEvent, { type: "turn.status" }>) {
    const turnId = this.turnId;
    const diagram = this.diagram!;
    try {
      if (this.failure) throw new Error(this.failure);
      if (!diagram.complete || !diagram.source.trim()) throw new Error("Mermaid generation ended without a complete diagram code block.");
      const result = await this.render({ format: "mermaid", operationId: diagram.operationId, source: diagram.source });
      if (!isRecord(result) || !Array.isArray(result.elementIds) || !result.elementIds.length || !(typeof result.elementCount === "number" && result.elementCount > 0) || !isRecord(result.bounds)) {
        throw new Error("The canvas did not confirm placement of the generated diagram.");
      }
      if (!this.current(turnId)) return;
      this.emit({ type: "assistant.final", data: { itemId: `${diagram.itemId}-placement`, text: "Added the diagram to your canvas." } });
      this.emit(terminal);
    } catch (error) {
      if (!this.current(turnId)) return;
      this.emit({ type: "turn.status", data: { status: "failed", error: error instanceof Error ? error.message : "The diagram could not be placed on the canvas." } });
    }
  }

  visibleHistory<T extends { id: string; role: string; text: string }>(messages: T[]): T[] {
    return visibleFastDiagramHistory(messages).map((message) => message.role === "assistant" && this.consumedMessages.has(message.id)
      ? { ...message, text: "Generated a canvas diagram." }
      : message);
  }

  snapshot(): BridgeEvent | undefined {
    const diagram = this.diagram;
    if (!diagram || !diagram.source || !this.current(this.turnId) || !this.context().enabled) return;
    return { type: "diagram.source", data: { itemId: diagram.itemId, operationId: diagram.operationId, source: diagram.source, status: diagram.complete ? "submitted" : "streaming" } };
  }

  private operationId(itemId: string) {
    return `fast-${createHash("sha256").update(`${this.turnId}:${itemId}`).digest("hex").slice(0, 24)}`;
  }

  private prepare() {
    const context = this.context();
    if (context.turnId && this.turnId !== context.turnId) {
      this.turnId = context.turnId;
      this.messages.clear();
      this.diagram = null;
      this.finishing = false;
      this.cancelled = false;
      this.toolRendered = false;
      this.failure = undefined;
    }
    return context;
  }

  private current(turnId: string | null) {
    return !this.cancelled && this.turnId === turnId && this.context().turnId === turnId;
  }
}
