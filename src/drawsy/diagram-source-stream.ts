import {
  MAX_DIAGRAM_SOURCE_BYTES,
  isRecord,
  type BridgeEvent,
} from "./protocol.js";

type SourceStatus = "streaming" | "submitted";

/** Decode the completed prefix of a JSON string without inventing unfinished characters. */
function sourcePrefix(input: string): string | undefined {
  const match = /"source"\s*:\s*"/.exec(input);
  if (!match) return undefined;
  let encoded = "";
  for (
    let index = match.index + match[0].length;
    index < input.length;
    index++
  ) {
    const character = input[index];
    if (character === '"') break;
    if (character !== "\\") {
      encoded += character;
      continue;
    }
    const escape = input[index + 1];
    if (!escape) break;
    if (escape === "u") {
      const digits = input.slice(index + 2, index + 6);
      if (digits.length < 4) break;
      if (!/^[0-9a-f]{4}$/i.test(digits)) return undefined;
      encoded += input.slice(index, index + 6);
      index += 5;
    } else {
      if (!'"\\/bfnrt'.includes(escape)) return undefined;
      encoded += character + escape;
      index++;
    }
  }
  try {
    return JSON.parse(`"${encoded}"`) as string;
  } catch {
    return undefined;
  }
}

/** Only diagram source crosses this event boundary, never unrelated tool arguments. */
export class DiagramSourceStream {
  private readonly calls = new Map<
    string,
    { tool: string; raw: string; source?: string; status?: SourceStatus; operationId?: string }
  >();

  update(
    itemId: string,
    tool: string,
    input: unknown,
    status: SourceStatus = "streaming",
    append = false
  ): BridgeEvent | undefined {
    if (!itemId) return;
    const previous = this.calls.get(itemId);
    const name = tool || previous?.tool || "";
    if (!/(?:^|[_.:/\s-])render_diagram_code$/.test(name)) return;
    let raw = typeof input === "string" ? input : "";
    if (append) raw = (previous?.raw || "") + raw;
    if (Buffer.byteLength(raw, "utf8") > MAX_DIAGRAM_SOURCE_BYTES * 6 + 4096)
      return;
    const value = isRecord(input)
      ? input
      : (() => {
          try {
            return JSON.parse(raw) as unknown;
          } catch {
            return undefined;
          }
        })();
    if (
      isRecord(value) &&
      value.format !== undefined &&
      value.format !== "mermaid"
    )
      return;
    const source =
      isRecord(value) && typeof value.source === "string"
        ? value.source
        : sourcePrefix(raw);
    const operationId = isRecord(value) && typeof value.operationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value.operationId)
      ? value.operationId
      : previous?.operationId;
    if (this.calls.size >= 128 && !previous)
      this.calls.delete(this.calls.keys().next().value!);
    this.calls.set(itemId, { tool: name, raw, source, status, operationId });
    if (
      !source ||
      Buffer.byteLength(source, "utf8") > MAX_DIAGRAM_SOURCE_BYTES ||
      (previous?.source === source && previous.status === status && previous.operationId === operationId)
    )
      return;
    return { type: "diagram.source", data: { itemId, ...(operationId ? { operationId } : {}), source, status } };
  }
}
