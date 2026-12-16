// SPDX-License-Identifier: GPL-3.0-only
// This runs inside the worker. The host speaks newline-free USI commands.
interface Module {
  ccall: (name: string, ret: string, kinds: string[], args: string[]) => number;
  FS: { writeFile(path: string, data: Uint8Array | string): void };
  addMessageListener(listener: (line: string) => void): void;
}
interface Init {
  model: Uint8Array;
  width: 2048 | 4096;
}
type Line = string | { error: string };
export function bridge(create: (init: Init) => Promise<Module>, post: (line: Line) => void) {
  let engine: Module;
  const receive = (line: string) => post(String(line));
  console.log = receive;
  const send = async (line: string) => {
    while (engine.ccall("usi_command", "number", ["string"], [line])) {
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
  };
  async function handle(command: string | Init) {
    if (typeof command !== "string") {
      const model = command.model;
      engine = await create(command);
      engine.addMessageListener(receive);
      engine.FS.writeFile("/nn.bin", model.subarray(0, -1003104));
      engine.FS.writeFile("/progress.bin", model.subarray(-1003104));
      engine.FS.writeFile("/eval_options.txt", "FV_SCALE 24\n");
      return;
    }
    if (command === "isready") {
      for (const [name, value] of Object.entries({
        Threads: 1,
        USI_Hash: 16,
        EvalDir: ".",
        BookFile: "no_book",
        NetworkDelay: 0,
        NetworkDelay2: 0,
      }))
        await send("setoption name " + name + " value " + value);
    }
    await send(command);
  }
  let queue = Promise.resolve();
  return (command: string | Init) => {
    queue = queue.then(() => handle(command)).catch((e) => post({ error: String(e) }));
  };
}
