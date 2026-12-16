// SPDX-License-Identifier: GPL-3.0-only
import { fork } from "node:child_process";
import { createInterface } from "node:readline";
import type { BackendOptions, UsiWorker } from "../types.js";
import { widthOf } from "./width.js";

export async function yaneuraou({ model, onLine, onError }: BackendOptions): Promise<UsiWorker> {
  const width = widthOf(model);
  // The Node Emscripten build writes USI directly to file descriptor 1.
  const child = fork(new URL("./node-worker.js", import.meta.url), [], {
    execArgv: [],
    serialization: "advanced",
    stdio: ["ignore", "pipe", "inherit", "ipc"],
  });
  const stdout = createInterface({ input: child.stdout! });
  stdout.on("line", onLine);
  child.on("message", (data) =>
    typeof data === "string"
      ? onLine(data)
      : onError(Error(String((data as { error: string }).error))),
  );
  child.on("error", onError);
  child.on("exit", (code) => {
    if (!child.killed) onError(Error("Engine exited: " + code));
  });
  child.send({ model, width });
  return {
    send: (line) => child.send(line),
    terminate: () => {
      stdout.close();
      child.kill();
    },
  };
}
