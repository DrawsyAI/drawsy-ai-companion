import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const extension = process.platform === "win32" ? ".exe" : "";
const bundled = fileURLToPath(
  new URL(`./native/${process.platform}-${process.arch}/drawsy-word-predictor${extension}`, import.meta.url)
);

export const createWordPredictor = () => {
  const binary = process.env.DRAWSY_WORD_PREDICTOR_BINARY || bundled;
  let child: ChildProcessWithoutNullStreams | undefined;
  let reply: ((suffix: string | null) => void) | undefined;

  const close = () => {
    child?.kill();
    child = undefined;
    reply?.(null);
  };

  const start = () => {
    const worker = spawn(binary, [], { windowsHide: true });
    child = worker;
    worker.stderr.resume();
    const lines = createInterface({ input: worker.stdout });
    lines.on("line", (line) => {
      if (child !== worker) return;
      try {
        const value: unknown = JSON.parse(line);
        const suffix = typeof value === "string" && /^[\p{L}\p{M}'’-]{1,80}$/u.test(value)
          ? value
          : null;
        reply?.(suffix);
      } catch {
        close();
      }
    });
    const stopped = () => {
      lines.close();
      if (child === worker) {
        child = undefined;
        reply?.(null);
      }
    };
    worker.on("error", stopped);
    worker.once("close", stopped);
    worker.stdin.on("error", () => {
      if (child === worker) close();
    });
    return worker;
  };

  return {
    available: () => existsSync(binary),
    close: () => {
      child?.stdin.end();
    },
    predict(text: string): Promise<string | null> {
      if (reply || !existsSync(binary)) return Promise.resolve(null);

      const worker = child ?? start();
      return new Promise((resolve) => {
        const timer = setTimeout(close, 1500);
        reply = (suffix) => {
          clearTimeout(timer);
          reply = undefined;
          resolve(suffix);
        };
        worker.stdin.write(JSON.stringify(text) + "\n");
      });
    }
  };
};
