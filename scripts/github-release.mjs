import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const integrity = (bytes) => `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

export async function waitForPublicPackage(version, expectedIntegrity, {
  fetchPackage = fetch,
  pause = () => new Promise((resolve) => setTimeout(resolve, 15_000)),
  attempts = 60,
} = {}) {
  const get = async (url) => {
    const response = await fetchPackage(url, {
      headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`npm returned HTTP ${response.status} for ${url}.`);
    return response;
  };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const response = await get(`https://registry.npmjs.org/@drawsy%2Fcompanion/${version}`);
    if (response) {
      const manifest = await response.json();
      assert.equal(manifest.name, "@drawsy/companion");
      assert.equal(manifest.version, version);
      assert.equal(manifest.dist?.integrity, expectedIntegrity, "npm package differs from the tested tarball.");
      const archiveUrl = new URL(manifest.dist.tarball);
      assert.equal(archiveUrl.origin, "https://registry.npmjs.org");
      const archive = await get(archiveUrl.href);
      if (archive) {
        assert.equal(integrity(Buffer.from(await archive.arrayBuffer())), expectedIntegrity);
        return;
      }
    }
    console.log(`Waiting for @drawsy/companion@${version} to become downloadable (${attempt}/${attempts}).`);
    if (attempt < attempts) await pause();
  }
  throw new Error("npm has not made the tested package downloadable yet. Verify availability before retrying; do not republish the version.");
}

export const releaseNotes = (version, repository, source) => `Install [@drawsy/companion@${version} from npm](https://www.npmjs.com/package/@drawsy/companion/v/${version}). Requires Node.js 22 or later.

With npm:

\`\`\`sh
npm install --global --ignore-scripts @drawsy/companion@${version}
drawsy-companion setup
\`\`\`

With Bun:

\`\`\`sh
bun add --global --ignore-scripts @drawsy/companion@${version}
drawsy-companion setup
\`\`\`

Run in the current terminal with npx:

\`\`\`sh
npx --yes --package @drawsy/companion@${version} drawsy-companion serve
\`\`\`

[Installation and updates](https://github.com/${repository}/blob/${source}/docs/cli-install.md) · [Source commit](https://github.com/${repository}/commit/${source})
`;

async function main() {
  const { PACKAGE_VERSION: version, RELEASE_SOURCE_SHA: source, GH_REPO: repository, CLI_TARBALL: tarball } = process.env;
  assert(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version ?? ""), "PACKAGE_VERSION is required.");
  assert(/^[a-f0-9]{40}$/.test(source ?? ""), "RELEASE_SOURCE_SHA must be the full commit SHA.");
  assert(/^[\w.-]+\/[\w.-]+$/.test(repository ?? ""), "GH_REPO is required.");
  assert(tarball, "CLI_TARBALL is required.");
  await waitForPublicPackage(version, integrity(await readFile(tarball)));

  const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const api = (route) => {
    try { return JSON.parse(gh(["api", `repos/${repository}/${route}`])); }
    catch (error) {
      if (String(error.stderr).includes("(HTTP 404)")) return null;
      throw error;
    }
  };
  const tag = `cli-v${version}`;
  const tagRef = api(`git/ref/tags/${tag}`);
  const tagged = tagRef ? api(`commits/${tag}`) : null;
  if (tagged) assert.equal(tagged.sha, source, `${tag} points to a different source commit.`);
  const existing = api(`releases/tags/${tag}`);
  if (existing && !existing.draft) {
    assert(tagged, "The published release has no matching source tag.");
    console.log(existing.html_url);
    return;
  }
  if (existing) {
    const target = api(`commits/${existing.target_commitish}`);
    assert.equal(tagged?.sha ?? target?.sha, source, "The release draft targets a different source commit.");
    assert.equal(existing.assets.length, 0, "The release draft already has assets; review it before publishing.");
  }
  const temporary = await mkdtemp(path.join(os.tmpdir(), "drawsy-release-notes-"));
  try {
    const notes = path.join(temporary, "notes.md");
    await writeFile(notes, releaseNotes(version, repository, source));
    const prerelease = version.includes("-");
    const args = existing ? ["release", "edit", tag, "--draft=false"] : ["release", "create", tag, "--target", source];
    args.push("--repo", repository, "--title", `Drawsy Companion ${version}`, "--notes-file", notes);
    args.push(prerelease ? "--latest=false" : "--latest");
    if (prerelease) args.push("--prerelease");
    console.log(gh(args));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
