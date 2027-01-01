import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { notifyCliReady } from "./cli-ipc.js";

const helper = new URL("./cli-ipc.js", import.meta.url).href;

test("readiness reaches the parent before the child disconnects", { timeout: 5000 }, async (context) => {
  const child = spawn(process.execPath, ["--input-type=module", "-e", `
    import { notifyCliReady } from ${JSON.stringify(helper)};
    await notifyCliReady();
    process.stdout.write("ready sent");
  `], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  context.after(() => { child.kill(); });
  assert(child.stdout && child.stderr);
  let output = "";
  let errors = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { errors += chunk; });
  const exited = once(child, "exit");
  const disconnected = once(child, "disconnect");
  const [message] = await once(child, "message");
  assert.deepEqual(message, { ready: true });
  await disconnected;
  assert.deepEqual(await exited, [0, null]);
  assert.equal(output, "ready sent");
  assert.equal(errors, "");
});

test("a child remains usable after its parent closes IPC", { timeout: 5000 }, async (context) => {
  const child = spawn(process.execPath, ["--input-type=module", "-e", `
    import { notifyCliReady } from ${JSON.stringify(helper)};
    import { once } from "node:events";
    const disconnected = once(process, "disconnect");
    process.send({ waiting: true });
    await disconnected;
    await notifyCliReady();
    process.stdout.write("still running");
  `], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  context.after(() => { child.kill(); });
  assert(child.stdout && child.stderr);
  let output = "";
  let errors = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { errors += chunk; });
  const exited = once(child, "exit");
  await once(child, "message");
  child.disconnect();
  assert.deepEqual(await exited, [0, null]);
  assert.equal(output, "still running");
  assert.equal(errors, "");
});

test("readiness tolerates a parent closing during send and reports other failures", async () => {
  for (const code of ["EPIPE", "ERR_IPC_CHANNEL_CLOSED", "EIO"]) {
    const error = Object.assign(new Error("send failed"), { code });
    const channel = {
      connected: true,
      send: ((message: unknown, callback: (error: Error | null) => void) => {
        channel.connected = false;
        callback(error);
        return false;
      }) as NodeJS.Process["send"],
      disconnect: () => { assert.fail("A closed channel must not be disconnected again."); },
    };
    if (code === "EIO") await assert.rejects(notifyCliReady(channel), error);
    else await notifyCliReady(channel);
  }
});
