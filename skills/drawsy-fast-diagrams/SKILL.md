---
name: drawsy-fast-diagrams
description: Generate semantic Mermaid source and render it through Drawsy Fast Mode when a user requests a diagram on the attached canvas.
---

# Drawsy Fast Diagrams

For a new standalone diagram on a canvas, read the canvas and its capabilities in parallel when available, then stream one fenced `mermaid` block as assistant text. Start its source with the comment `%% drawsy-live-canvas` on its own line, followed by the Mermaid diagram. Drawsy draws it directly on the canvas while you write and automatically places it when you finish. Do not call `render_diagram_code` for this streamed diagram or repeat its source; the app acknowledges placement after the renderer confirms it. Drawsy's renderer owns layout and visual quality.

- Choose the diagram family and orientation from the user's intent and the canvas. Use `diagramCode.nativeEditableTypes` and `diagramCode.sourceMaxBytes` from `get_canvas_capabilities` for live support and limits. Preserve the user's facts and values. Consult [Mermaid syntax](https://mermaid.js.org/intro/syntax-reference.html) when needed. Drawsy's installed parser determines what works.
- Let the converter find clear space on the canvas. On a presentation surface, or when replacing an existing diagram by operation ID, use `render_diagram_code` with `presentationFrame` or `replaceOperationId` as appropriate. Do not stage test diagrams or compare orientations on the canvas.
- The render tool waits for browser insertion before returning when used for presentation or replacement. A successful result with nonempty `elementIds`, positive `elementCount` and `bounds` is the final placement confirmation. Read `outputKind` so an image fallback is described as an image. Give a brief acknowledgement and stop. Do not reread the canvas, inspect layout, capture an image, review design, polish or replace a successfully placed diagram.
- If the tool reports an actionable conversion or insertion failure, make one focused retry. Use a fresh `operationId` for changed source. Reuse an operation ID only for an unchanged retry. If it still fails, report the failure. Do not retry successful placement for cosmetic reasons.
- Use the normal canvas tools for requested edits and cleanup of existing elements. Create new diagrams through the converter.
