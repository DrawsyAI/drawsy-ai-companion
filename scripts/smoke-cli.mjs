import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const arguments_ = process.argv.slice(2);
assert(arguments_.every((argument) => argument === "--bun"), "Usage: node scripts/smoke-cli.mjs [--bun]");
const tarball = path.join(root, "release", "cli", `drawsy-companion-${source.version}.tgz`);
const temporary = await mkdtemp(path.join(os.tmpdir(), "drawsy-companion-smoke-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const run = (command, arguments_, env = {}) => {
  try {
    return execFileSync(command, arguments_, {
      cwd: temporary,
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        npm_config_cache: path.join(temporary, "npm-cache"),
        npm_config_update_notifier: "false",
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (error.stdout) process.stderr.write(error.stdout);
    if (error.stderr) process.stderr.write(error.stderr);
    throw error;
  }
};

const checkCommands = (command, prefix = [], env = {}) => {
  assert.equal(run(command, [...prefix, "--version"], env).trim(), source.version);
  assert.match(run(command, [...prefix, "--help"], env), /Drawsy Companion/);
};

try {
  const manifest = JSON.parse(run("tar", ["-xOf", tarball, "package/package.json"]));
  assert.equal(manifest.name, "@drawsy/companion");
  assert.equal(manifest.version, source.version);
  assert.equal(manifest.private, false);
  assert.equal(manifest.type, "module");
  assert.equal(manifest.engines.node, ">=22");
  assert.equal(manifest.bin["drawsy-companion"], "dist/drawsy/cli.js");
  assert.equal(manifest.bin["drawsy-ai-mcp"], "dist/drawsy/mcp.js");
  assert.equal(manifest.scripts, undefined, "Published package must have no lifecycle scripts.");
  assert.equal(manifest.devDependencies, undefined);
  assert.equal(manifest.dependencies?.electron, undefined);
  assert.equal(manifest.dependencies?.["electron-builder"], undefined);

  const files = run("tar", ["-tzf", tarball]).trim().split(/\r?\n/);
  for (const file of files) {
    assert(
      /^package\/(?:dist\/drawsy\/|skills\/|package\.json$|README\.md$|LICENSE$|THIRD_PARTY_NOTICES\.md$)/.test(file),
      `Unexpected package file: ${file}`,
    );
    assert(!file.endsWith(".test.js") && !file.endsWith(".map"), `Unexpected build file: ${file}`);
  }
  for (const entry of Object.values(manifest.bin)) {
    assert.match(run("tar", ["-xOf", tarball, `package/${entry}`]), /^#!\/usr\/bin\/env node\r?\n/);
  }
  console.log(`Package metadata and contents passed for ${manifest.name}@${manifest.version}.`);

  const npmPrefix = path.join(temporary, "npm-global");
  run(npm, ["install", "--global", "--prefix", npmPrefix, "--ignore-scripts", "--no-audit", "--no-fund", tarball]);
  const npmEntry = process.platform === "win32"
    ? path.join(npmPrefix, "node_modules", "@drawsy", "companion", "dist", "drawsy", "cli.js")
    : path.join(npmPrefix, "lib", "node_modules", "@drawsy", "companion", "dist", "drawsy", "cli.js");
  checkCommands(process.execPath, [npmEntry]);
  console.log("npm global installation passed --version and --help.");

  checkCommands(npm, ["exec", "--yes", "--ignore-scripts", "--package", tarball, "--", "drawsy-companion"]);
  console.log("npm exec passed --version and --help with the packed package.");

  if (arguments_.includes("--bun")) {
    const bunEnvironment = {
      BUN_INSTALL_GLOBAL_DIR: path.join(temporary, "bun-global"),
      BUN_INSTALL_BIN: path.join(temporary, "bun-bin"),
      BUN_INSTALL_CACHE_DIR: path.join(temporary, "bun-cache"),
    };
    run("bun", ["add", "--global", "--ignore-scripts", tarball], bunEnvironment);
    const bunEntry = path.join(bunEnvironment.BUN_INSTALL_BIN, process.platform === "win32" ? "drawsy-companion.exe" : "drawsy-companion");
    checkCommands(bunEntry, [], bunEnvironment);
    checkCommands("bun", ["x", "--cwd", bunEnvironment.BUN_INSTALL_GLOBAL_DIR, "--no-install", "--package", "@drawsy/companion", "drawsy-companion"], {
      ...bunEnvironment,
      PATH: `${bunEnvironment.BUN_INSTALL_BIN}${path.delimiter}${process.env.PATH ?? ""}`,
    });
    console.log("Bun global installation and bunx passed --version and --help.");
  } else {
    console.log("Bun checks skipped. Pass --bun when Bun is installed.");
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
