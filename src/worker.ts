type Reply = {
  ok: boolean;
  error?: string;
  result?: {
    bestmove: string;
    ponder?: string;
    elapsed_ms: number;
    score: number;
    depth: number;
    nodes: number;
    pv: string[];
  };
};
declare class MiniEngine {
  static create(data: Uint8Array): Promise<MiniEngine>;
  loadModel(model: Uint8Array): Reply;
  request(command: Record<string, unknown>): Reply;
}
export function installWorker() {
  // Appended to the upstream MIT SDK by scripts/build.js. Inside a dedicated worker.
  let engine: MiniEngine;
  let commands = Promise.resolve();
  function check(reply: Reply) {
    if (!reply.ok) throw Error(reply.error);
    return reply.result;
  }
  async function execute(line: string | { wasm: Uint8Array; model: Uint8Array }) {
    if (typeof line !== "string") {
      engine = await MiniEngine.create(line.wasm);
      check(engine.loadModel(line.model));
      check(engine.request({ command: "configure", threads: 1, hash_mb: 16 }));
    } else if (line === "usi") postMessage("usiok");
    else if (line === "isready") postMessage("readyok");
    else if (line.startsWith("position ")) {
      const [base, trail] = line.slice(9).split(" moves ");
      const sfen = base.startsWith("sfen ") ? base.slice(5) : base;
      check(
        engine.request({ command: "set_position", sfen, moves: trail ? trail.split(" ") : [] }),
      );
    } else if (line.startsWith("go ")) {
      const ms = Number(line.match(/(?:byoyomi|movetime) (\d+)/)![1]);
      const depth = Number(line.match(/depth (\d+)/)?.[1] ?? 64);
      const r = check(engine.request({ command: "search", depth, movetime_ms: ms }))!;
      postMessage(
        "info depth " +
          r.depth +
          " time " +
          r.elapsed_ms +
          " nodes " +
          r.nodes +
          " score cp " +
          r.score +
          " pv " +
          (r.pv || []).join(" "),
      );
      postMessage("bestmove " + (r.bestmove || "resign") + (r.ponder ? " ponder " + r.ponder : ""));
    }
  }
  globalThis.onmessage = (e) => {
    commands = commands
      .then(() => execute(e.data))
      .catch((error) => postMessage({ error: error.message }));
  };
}
