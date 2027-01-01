import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  autoLoadedBundledSkills,
  codexSkillInputs,
  getDeveloperInstructions,
  loadBundledFastDiagramSkill,
  loadBundledSkillPrompt,
  loadBundledSkill,
  loadBundledSkills
} from "./codex-app-server.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.."
);

// Skills whose SKILL.md body is inlined into the prompt for OpenCode, Pi,
// ACP and DeepSeek. Only the body reaches those models, so it must stand alone.
const INLINED_SKILLS = [
  "drawsy-beautify-diagrams",
  "drawsy-fast-diagrams",
  "drawsy-teaching-diagrams",
];

const registeredMcpNames = async () => {
  const source = await readFile(
    path.join(repoRoot, "src/drawsy/mcp.ts"),
    "utf8"
  );
  const tools = [...source.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map(
    (match) => match[1]!
  );
  const actionEnum = source.match(/action:\s*z\.enum\(\[([\s\S]*?)\]\)/);
  assert.ok(actionEnum, "control_canvas action enum was not found in mcp.ts.");
  const actions = [...actionEnum[1]!.matchAll(/"([a-z_]+)"/g)].map(
    (match) => match[1]!
  );
  return { tools: new Set(tools), actions: new Set(actions) };
};

test("the beautify skill is bundled with its name and description", async () => {
  const skills = await loadBundledSkills();
  const beautify = skills.find(
    (skill) => skill.name === "drawsy-beautify-diagrams"
  );
  assert.ok(beautify, "drawsy-beautify-diagrams is not bundled.");
  assert.match(beautify.description, /beautify/i);
  assert.equal(
    path.resolve(beautify.path),
    path.join(repoRoot, "skills", "drawsy-beautify-diagrams", "SKILL.md")
  );
});

test("inlined bundled skills load as a self-contained body", async () => {
  for (const name of INLINED_SKILLS) {
    const body = await loadBundledSkill(name);
    assert.ok(body, `${name} did not load.`);
    assert.doesNotMatch(body, /^---/, `${name} kept its frontmatter.`);
    assert.match(body, /^# /, `${name} does not start with its title.`);
    const localLinks = [...body.matchAll(/\]\(([^)]+)\)/g)]
      .map((match) => match[1]!)
      .filter((target) => !/^https?:\/\//.test(target));
    assert.deepEqual(
      localLinks,
      [],
      `${name} links to local files that inlined prompts cannot reach.`
    );
  }
});

test("the beautify skill names only Drawsy MCP tools and canvas actions that exist", async () => {
  const body = await loadBundledSkill("drawsy-beautify-diagrams");
  assert.ok(body);
  const { tools, actions } = await registeredMcpNames();
  // Layout finding kinds reported by inspect_current_canvas_layout.
  const findingKinds = new Set(["connector_collision"]);
  const named = [...body.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(
    (match) => match[1]!
  );
  assert.ok(named.length > 0);
  const unknown = [...new Set(named)].filter(
    (name) => !tools.has(name) && !actions.has(name) && !findingKinds.has(name)
  );
  assert.deepEqual(unknown, [], `Unknown tools or actions: ${unknown.join(", ")}`);
});

test("the beautify skill auto-loads on canvas and presentation turns outside Fast Mode", async () => {
  const skillPath = path.join(
    repoRoot,
    "skills",
    "drawsy-beautify-diagrams",
    "SKILL.md"
  );
  for (const surface of ["canvas", "presentation"] as const) {
    const skills = await autoLoadedBundledSkills(surface, "draw", []);
    assert.deepEqual(
      skills.map((skill) => ({ ...skill, path: path.resolve(skill.path) })),
      [{ name: "drawsy-beautify-diagrams", path: skillPath }]
    );
  }
});

test("the beautify skill does not auto-load in Fast Mode, off-canvas, or twice", async () => {
  for (const surface of ["canvas", "presentation"] as const) {
    assert.deepEqual(await autoLoadedBundledSkills(surface, "fast", []), []);
  }
  for (const surface of ["kanban", "jira", "neutral"] as const) {
    assert.deepEqual(await autoLoadedBundledSkills(surface, "draw", []), []);
  }
  const [beautify] = await autoLoadedBundledSkills("canvas", "draw", []);
  assert.ok(beautify);
  assert.deepEqual(
    await autoLoadedBundledSkills("canvas", "draw", [beautify]),
    []
  );
});

test("Fast canvas and presentation instructions finish on browser placement without visual review", async () => {
  const skill = await loadBundledFastDiagramSkill();
  assert.match(skill, /tool waits for browser insertion/);
  assert.match(skill, /stream one fenced `mermaid` block as assistant text/);
  assert.match(skill, /draws it directly on the canvas while you write/);
  assert.match(skill, /final placement confirmation/);
  assert.match(skill, /Do not reread the canvas, inspect layout, capture an image, review design, polish or replace/);
  assert.doesNotMatch(skill, /then verify the result once|one focused replacement|Then check the corrected result/);
  for (const surface of ["canvas", "presentation"] as const) {
    const instructions = getDeveloperInstructions(surface, null, "private", "fast");
    assert.match(instructions, /successful result with nonempty elementIds, positive elementCount and bounds is the final placement confirmation/);
    assert.match(instructions, /acknowledge it briefly and stop/);
    assert.match(instructions, /Only retry an actionable conversion or insertion failure/);
    assert.doesNotMatch(instructions, /do one final rendered capture review|after each visual pass|one relevant check of the inserted diagram/);
    const simple = getDeveloperInstructions(surface, null, "private", "draw");
    assert.match(simple, /after each visual pass/);
    assert.match(simple, /one final rendered capture review/);
    const startup = getDeveloperInstructions(surface, null, "private");
    assert.match(startup, /When a turn enables Fast Mode, follow this workflow instead/);
    assert.match(startup, /final placement confirmation/);
    assert.match(startup, /following Simple\/Draw and visual-review guidance applies only when Fast Mode is off/);
  }
});

test("Codex receives every bundled skill as inline text with a usable folder", async () => {
  const bundled = await loadBundledSkills();
  assert.ok(bundled.some((skill) => skill.name === "drawsy-browser-use"));
  const inputs = await codexSkillInputs(
    bundled.map(({ name, path: skillPath }) => ({ name, path: skillPath }))
  );
  for (const [index, input] of inputs.entries()) {
    const name = bundled[index]!.name;
    assert.equal(input.type, "text", `${name} was not inlined for Codex.`);
    const text = (input as { text: string }).text;
    assert.ok(text.startsWith(`Selected Drawsy skill "${name}":\n# `));
    assert.doesNotMatch(text, /^---/m, `${name} kept its frontmatter.`);
    const folder = text.match(/Relative paths in this skill resolve from (.+)\.$/);
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)]
      .map((match) => match[1]!)
      .filter((target) => !/^https?:\/\//.test(target));
    if (links.length) {
      assert.ok(folder, `${name} has relative links but no folder note.`);
      for (const link of links) {
        await access(path.join(folder[1]!, link));
      }
    } else {
      assert.equal(folder, null);
    }
  }
});

test("Codex keeps native skill inputs for skills outside the bundled folder", async () => {
  const native = { name: "documents", path: "/plugins/documents/skills/documents/SKILL.md" };
  const lookalike = { name: "drawsy-beautify-diagrams", path: "/elsewhere/drawsy-beautify-diagrams/SKILL.md" };
  assert.deepEqual(await codexSkillInputs([native, lookalike]), [
    { type: "skill", ...native },
    { type: "skill", ...lookalike }
  ]);
});

test("every engine gets each bundled skill's text, with a folder for its relative links", async () => {
  const bundled = await loadBundledSkills();
  assert.ok(bundled.some((skill) => skill.name === "drawsy-browser-use"));
  for (const skill of bundled) {
    const text = await loadBundledSkillPrompt({ name: skill.name, path: skill.path });
    assert.ok(text, `${skill.name} does not reach non-Codex engines.`);
    assert.doesNotMatch(text, /^---/, `${skill.name} kept its frontmatter.`);
    assert.match(text, /^# /);
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)]
      .map((match) => match[1]!)
      .filter((target) => !/^https?:\/\//.test(target));
    const folder = text.match(/Relative paths in this skill resolve from (.+)\.$/);
    if (links.length) {
      assert.ok(folder, `${skill.name} has relative links but no folder note.`);
      for (const link of links) await access(path.join(folder[1]!, link));
    }
  }
});

test("skills outside the bundled folder are not treated as bundled", async () => {
  assert.equal(
    await loadBundledSkillPrompt({ name: "documents", path: "/plugins/documents/skills/documents/SKILL.md" }),
    null
  );
  assert.equal(
    await loadBundledSkillPrompt({ name: "drawsy-browser-use", path: "/elsewhere/drawsy-browser-use/SKILL.md" }),
    null
  );
});
