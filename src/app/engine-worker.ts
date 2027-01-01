import { parentPort } from "node:worker_threads";
import { readLocalEngineStatus } from "../drawsy/engine-status.js";

// Use the existing platform-specific resolver without blocking Electron's
// event loop on synchronous CLI probes. The worker exits after one scan.
parentPort!.postMessage(readLocalEngineStatus());
