// Set DRAWSY_WORD_PREDICTOR_BINARY for local testing. Use this script to
// stage a release binary only after clearing the upstream data rights.
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "native", "word-predictor");
const target = path.join(source, "target");
const destination = path.join(root, "dist", "drawsy", "native", `${process.platform}-${process.arch}`);
const binary = process.platform === "win32" ? "drawsy-word-predictor.exe" : "drawsy-word-predictor";

const cargo = (args, options) =>
  execFileSync("rustup", ["run", "nightly-2026-11-08", "cargo", ...args], options);
const manifest = path.join(source, "Cargo.toml");
const metadata = JSON.parse(cargo(
  ["metadata", "--locked", "--format-version", "1", "--manifest-path", manifest],
  { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
));
const upstream = metadata.packages.find((entry) => entry.name === "omp-predict");
if (!upstream) throw new Error("Could not locate the pinned OMP predictor.");
const staging = mkdtempSync(path.join(os.tmpdir(), "drawsy-word-predictor-"));
try {
  cpSync(path.join(source, "src"), path.join(staging, "src"), { recursive: true });
  const predictor = path.dirname(upstream.manifest_path);
  cpSync(predictor, path.join(staging, "upstream"), { recursive: true });
  const query = path.join(staging, "upstream", "src", "ngram", "query.rs");
  const original = readFileSync(query, "utf8");
  const guard = "if k_total == 0 || self.key_buf.chars().count() != k_total {";
  if (original.split(guard).length !== 2) throw new Error("OMP next-word patch no longer applies.");
  // An empty prefix lets the existing ranker score the whole vocabulary.
  writeFileSync(query, original.replace(guard, "if self.key_buf.chars().count() != k_total {"));

  // Materialize the resolved crate so path dependencies and workspace inheritance
  // in the temporary build do not depend on Cargo's checkout layout.
  let inherited = readFileSync(path.join(staging, "upstream", "Cargo.toml"), "utf8");
  for (const key of ["version", "edition", "license", "authors", "homepage", "repository"]) {
    inherited = inherited.replace(new RegExp(`^${key}\\.workspace = true`, "m"),
      `${key} = ${JSON.stringify(upstream[key] ?? "")}`);
  }
  inherited = inherited.replace(/\[lints\]\s*workspace = true/, "");
  for (const dependency of upstream.dependencies) {
    const declaration = [`version = ${JSON.stringify(dependency.req)}`];
    if (dependency.features.length) declaration.push(`features = ${JSON.stringify(dependency.features)}`);
    if (!dependency.uses_default_features) declaration.push("default-features = false");
    inherited = inherited.replace(
      new RegExp(`^${dependency.name}(?:\\.workspace = true| = .*workspace = true.*)$`, "m"),
      `${dependency.name} = { ${declaration.join(", ")} }`
    );
  }
  writeFileSync(path.join(staging, "upstream", "Cargo.toml"), inherited);
  writeFileSync(path.join(staging, "Cargo.toml"), readFileSync(manifest, "utf8")
    .replace(/^omp-predict = .*$/m, 'omp-predict = { path = "upstream" }'));
  writeFileSync(path.join(staging, "Cargo.lock"), readFileSync(path.join(source, "Cargo.lock"), "utf8")
    .replace(/^source = "git\+https:\/\/github\.com\/can1357\/oh-my-pi\.git[^"]*"\n/m, ""));
  cargo(["build", "--locked", "--release", "--manifest-path", path.join(staging, "Cargo.toml"),
    "--target-dir", target], { stdio: "inherit" });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
mkdirSync(destination, { recursive: true });
copyFileSync(path.join(target, "release", binary), path.join(destination, binary));
copyFileSync(path.join(source, "LICENSE-OMP"), path.join(destination, "LICENSE-OMP"));
if (process.platform !== "win32") chmodSync(path.join(destination, binary), 0o755);
