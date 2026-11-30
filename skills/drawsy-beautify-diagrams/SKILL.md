---
name: drawsy-beautify-diagrams
description: Design or polish a diagram on the attached Drawsy canvas or presentation so it reads like a finished, presentation-quality piece, using Drawsy's full native toolkit (shape variants, depth, sticky notes, boundaries, icons, connector routes, typography) chosen for this particular diagram. Use when the user asks to beautify, polish, clean up, restyle or make a diagram look better, or wants a new diagram drawn beautifully from the start; skip it for quick sketches the user wants left rough.
---

# Drawsy Beautify Diagrams

A beautiful diagram is one whose look explains it: what matters most is seen first, related things look related, flows read in one direction, and nothing on the canvas is there by accident. Decide the visual system for this diagram from its content, then apply it with restraint. There is no template. The techniques below are a toolkit; pick what the diagram needs and leave the rest.

This skill works for a new diagram (design it beautifully from the start) and for an existing one (improve it without losing the user's content or intent).

## 1. Read before you style

- Call `read_current_canvas` and `get_canvas_capabilities` (in parallel when possible). From the capabilities, note `theme`, `renderedCanvasBackgroundColor`, `paletteSwatches` (stored and rendered colors), `elementTypes`, `shapeVariants.kinds`, `arrowRoutes`, and on a presentation `presentationFrame`. These are the live catalog; do not assume a shape kind, element type or color exists without them.
- For an existing diagram, use `capture_canvas_context` on its element ids to see how it renders today. From `read_current_canvas`, collect the diagram's elements, bound labels, `relationships` (arrow ids with source and target), frames, groups, images, links and locked elements.
- Name the story in one sentence before touching anything: what the viewer must understand, what is primary, what is supporting context, and the reading order. Every styling decision below should serve that sentence.
- Preserve the user's facts, labels, values, links, custom data and deliberate choices (a palette, a font, a hand-drawn feel). Improve presentation, not content. If a label is ambiguous or wrong, ask or report it rather than rewriting it.

## 2. Choose the visual system for this diagram

Decide these once per diagram and apply them consistently.

**Hierarchy.** Usually three levels are enough: primary (the subject or main path), secondary (supporting nodes), context (boundaries, notes, legends). Express levels with size, fill strength, stroke weight and font size, not with more colors.

**Color by meaning.** Use a small set of hue families, typically two to four plus a neutral, each assigned to a meaning (a layer, an owner, a state, a quadrant). Pair a light tint fill with a darker stroke or text of the same family. Choose by the rendered swatches for the active theme; a stored color can render differently in dark mode. Reuse the canvas's existing palette when it has one. Keep large areas calm and light; save saturated color for the few things that need attention.

**Shape vocabulary.** Map each kind of thing to one shape and keep it: for example storage to a cylinder or database stack, people to a person, clients to a browser or device, command line tools to a terminal, documents to a document, decisions to a diamond, external systems to a cloud, services and steps to rounded rectangles. Shape variants are rectangles with a `shapeKind` from `shapeVariants.kinds`. Use a special shape only when it adds recognition; a diagram of twenty different shapes is noise.

**Structure.** Group with space first, then with boundaries. A boundary (trust zone, subsystem, team, phase) reads well as a large rounded rectangle with a dashed or dotted stroke, a transparent or very light fill, and its title at the top left inside it. Nest boundaries only as deep as the story needs. In presentations, a frame is a slide; keep content inside it.

**Typography.** Keep a clear scale: title, section header, node label, annotation, each step visibly smaller. Drawsy starts new text in Excalifont (`fontFamily` 5) with artist roughness; follow the canvas when it already has a style. Use a code font (`fontFamily` 3, Cascadia) for code, identifiers and commands. Use short labels inside shapes and put longer explanation in an annotation beside them.

**Finish.** Roughness 1 gives Drawsy's hand-made character; roughness 0 gives a crisp technical finish. Pick one for the diagram and apply it to shapes and connectors alike. Rounded corners suit friendly, product-like diagrams; sharp corners suit grids and tables.

## 3. Depth and accents (Drawsy toolkit)

Use these to make the important things feel tangible. Apply a technique to a role, not to random elements, and keep its parameters identical across the diagram.

**Offset shadow.** The signature finished-diagram look: a solid copy of the node sitting slightly behind it, offset down and to the right.

- Same `type`, `shapeKind`, `roundness`, `roughness`, `width` and `height` as the node; `x`/`y` shifted by the same small offset in one direction for the whole diagram (a few scene units, scaled to node size; small nodes need less).
- `fillStyle` `solid`, `backgroundColor` a darker tone of the node's own hue (or its stroke color), `strokeColor` the same tone or `transparent`, same `frameId` as the node. Judge the tone by its rendered swatch: the dark theme inverts stored colors, so a stored dark tone renders light there. Pick the stored color whose rendered result reads as depth against the rendered canvas background.
- No bound text and no arrows on the shadow. Arrows connect to the node.
- Put the shadow directly behind its node (see the ordering rules in section 5) and group the two by prepending one new shared id to both `groupIds`, so the user moves them together.
- Mark it with `customData: { "drawsyBeautify": { "role": "shadow", "of": "<node id>" } }` so later passes can find and resync it.
- Shadow the primary level, headers and pills, or one family of cards; not every element. Do not shadow images, embeds, text, arrows, sticky notes (which already carry a native soft shadow) or locked elements.

**Stacked copies.** To show replicas, a pool or "many of these", place one or two outline copies behind the node, each offset a little further, with the same stroke style and no fill. Mark them with role `stack`.

**Native depth.** An ellipse with `dimensionality: "3d"` renders as a cylinder, which suits storage and queues. Shape kinds such as cube, cylinder, horizontal cylinder, database stack and server rack carry depth on their own. Use them where the depth means something.

**Sticky notes.** When `elementTypes` includes `stickynote`, use sticky notes for comments, open questions, risks and callouts. They have a native soft shadow, so they read as notes laid on the diagram rather than part of its structure.

**Header pills and tags.** A short label on a small, tinted rounded rectangle (optionally with its own shadow) names a section, quadrant, column or lane. Use an emoji only when it fits the tone of the canvas.

**Icons.** When library tools are available, `search_library` and `read_library_item` find real icons (for example cloud service icons); place them with `insert_library_item` beside or inside the node, at one consistent size. Use images only when the user supplies or asks for them.

**Emphasis.** For the single most important idea, a loose freehand ellipse or underline in an accent color, or a stronger stroke, works better than making everything bold. One emphasis per view.

## 4. Layout and connectors

- Align to shared axes: common centers in a column, common top edges in a row, equal gaps between siblings. Use one spacing scale (for example a base gap and its multiples) for the whole diagram.
- Keep one reading direction for the main flow (left to right or top to bottom). Put inputs on the start side and results on the end side. Use symmetry only when the content is symmetric.
- Give boundaries an inner padding that clears their title, and leave clear space between neighboring boundaries.
- Create relationships with `create_or_update_connector` between the node ids. Choose the route for the relationship: `elbow` for architecture and orthogonal layouts, `straight` for short direct steps, `rounded` for loops, feedback and annotations. Keep one route style per relationship type.
- Distinguish relationship types with stroke style rather than color alone (for example solid for synchronous, dashed for async or optional). Keep arrowheads consistent.
- Put a short label on an arrow when the relationship is not obvious. Keep labels off other lines and nodes.
- Route around unrelated nodes; use `waypoints` to clean up a crossing. Arrows should land on node sides that face each other.

## 5. Apply it safely

These are how Drawsy's tools behave; most failed polish passes come from ignoring them.

**Z-order.** `apply_canvas_changes` adds new elements on top of the canvas, in the order they appear in `upsertElements`, unless `placeBelow` says otherwise. Existing elements keep their place. So:

- For new work, list backdrops first, then shadows and stacked copies, then nodes, then text and annotations, in one call per coherent pass; then add connectors and labels with their own tools.
- To put a shadow, stacked copy or backdrop behind an existing node, create it in `upsertElements` and map its id to the node's id in `placeBelow`, and in that same call upsert the node with the new shared group id prepended to its `groupIds` (the decoration carries the same list). Without that, Drawsy places the decoration under the node's whole existing group, where a filled boundary could hide it. Drawsy inserts it directly beneath the node, keeps it below the node's group and bound label, and gives it the node's frame. Several decorations for one node keep their listed order. The node keeps its id, label and arrows.
- After the call, check the render. If a decoration still covers its node (for example on an older Drawsy build that ignores `placeBelow`), delete that decoration and leave the node flat rather than rebuilding it.
- Never decorate images, embeds, locked elements, or elements you do not fully understand; leave them as they are and style around them.

**Restyle in place** whenever no new element is needed: colors, fill style, stroke style and width, roughness, font, font size, `shapeKind` on a rectangle, `dimensionality` on an ellipse, position and size. Upsert only the changed properties on the existing id.

**Mode limits.**

- Fast Mode accepts updates to existing ids only. Render with `render_diagram_code` as usual, then polish its returned `elementIds` in place (color by meaning, shape vocabulary, alignment, typography) in one focused pass and one check. Skip shadows, stacked copies and new annotations, and tell the user a normal (non-Fast) turn can add depth.
- In Draw mode, `control_canvas` is the only way to change the canvas. Read capabilities, then use `set_style` on selections for restyling, `set_tool` with a `shapeKind` for shape variants, and drags for placement. A shape you draw lands on top, so draw a backing shape before the node it sits behind.
- If library or image tools are not available in this session, do without them.

**Progress in passes** and look after each: (1) layout and structure, (2) color, shape and typography, (3) depth and accents, (4) connectors and labels, (5) annotations and emphasis. Read the canvas again whenever the next step depends on rendered geometry.

## 6. Review the rendered result

- Capture the diagram with `capture_canvas_context` and look at it as the viewer will. Run `inspect_current_canvas_layout` and fix real findings.
- The inspector recognizes decorations by their `customData.drawsyBeautify` tag and does not report them against their own node. If it still reports an `overlap` or `connector_collision` between a decoration and its own node, check the tag before changing geometry. Every other finding about the diagram needs a fix or a reason.
- Check: the primary element is seen first; the reading order is obvious; colors mean the same thing everywhere; every shadow sits exactly behind its node with the same offset; no label is clipped, wrapped badly or crowded; arrows start and end on the right nodes; nothing important sits outside its frame or boundary; contrast holds in the active theme.
- Report what changed and what you verified, and name anything you left as it was (for example locked or image elements).

## Avoid

- Applying the same treatment to every element; depth and color lose meaning when everything has them.
- Rainbow palettes, gradients of meaning that the viewer cannot decode, or color as the only carrier of meaning.
- Changing the user's words, numbers or relationships while restyling.
- Adding shadows on top of nodes (wrong order), shadows bound to arrows, or shadows that drift from their node.
- Decorative icons, emoji or notes that do not add information.
- Claiming the diagram is polished from tool responses alone, without a rendered check.
