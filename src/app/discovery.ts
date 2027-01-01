import { Worker } from "node:worker_threads";
import type { LocalEngineStatus } from "../drawsy/engine-status.js";

export class ScanTimeout extends Error {}

// A Windows worker's private environment is case-sensitive, unlike the main
// thread. Match the names read by our probes and cross-spawn without changing
// the case of unrelated variables or sharing mutable process state.
function windowsProbeEnvironment() {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    const name = key.toUpperCase();
    if (name === "COMSPEC") env.comspec = value;
    else if (["PATH", "PATHEXT", "APPDATA"].includes(name) || name.startsWith("DRAWSY_")) env[name] = value;
    else env[key] = value;
  }
  return env;
}

// The tray, window and simultaneous browser requests share work. Once a scan
// has settled, an explicit refresh always starts a new one.
export function scanEngines(signal: AbortSignal) {
  return new Promise<LocalEngineStatus[]>((resolve, reject) => {
    signal.throwIfAborted();
    const env = process.platform === "win32" ? windowsProbeEnvironment() : undefined;
    const worker = new Worker(new URL("./engine-worker.js", import.meta.url), { env });
    const stop = () => { void worker.terminate(); };
    signal.addEventListener("abort", stop, { once: true });
    const timeout = setTimeout(() => {
      reject(new ScanTimeout("Agent check timed out"));
      stop();
    }, 30_000);
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => {
      signal.removeEventListener("abort", stop);
      clearTimeout(timeout);
      // If a message arrived first, the promise is already resolved.
      reject(new Error("Agent check ended without a result"));
    });
  });
}
