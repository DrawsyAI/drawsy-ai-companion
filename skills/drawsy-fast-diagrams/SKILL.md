---
name: drawsy-fast-diagrams
description: Generate semantic Mermaid source and render it through Drawsy Fast Mode when a user requests a diagram on the attached canvas.
---

# Drawsy Fast Diagrams

For a new diagram, understand what the user wants to show, read the canvas and its capabilities in parallel when available, then submit one complete Mermaid source to `render_diagram_code`. Finish as soon as the tool confirms placement. Drawsy's renderer owns layout and visual quality.

- Choose the diagram family and orientation from the user's intent and the canvas. Use `diagramCode.nativeEditableTypes` and `diagramCode.sourceMaxBytes` from `get_canvas_capabilities` for live support and limits. Preserve the user's facts and values. Consult [Mermaid syntax](https://mermaid.js.org/intro/syntax-reference.html) when needed. Drawsy's installed parser determines what works.
- Let the converter find clear space on the canvas. Set `presentationFrame` only when the diagram belongs on a slide. Submit the finished source directly; there is no need to stage test diagrams or compare orientations on the canvas.
- The tool waits for browser insertion before returning. A successful result with nonempty `elementIds`, positive `elementCount` and `bounds` is the final placement confirmation. Read `outputKind` so an image fallback is described as an image. Give a brief acknowledgement and stop. Do not reread the canvas, inspect layout, capture an image, review design, polish or replace a successfully placed diagram.
- If the tool reports an actionable conversion or insertion failure, make one focused retry. Use a fresh `operationId` for changed source. Reuse an operation ID only for an unchanged retry. If it still fails, report the failure. Do not retry successful placement for cosmetic reasons.
- Use the normal canvas tools for requested edits and cleanup of existing elements. Create new diagrams through the converter.
