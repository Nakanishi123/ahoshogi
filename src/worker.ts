type Reply = {
  ok: boolean;
  error?: string;
  result?: {
    bestmove: string;
    alternatives: [score: number, pv: string[]][];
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
  let multiPV = 1;
  function check(reply: Reply) {
    if (!reply.ok) throw Error(reply.error);
    return reply.result;
  }
  async function execute(line: string | { wasm: Uint8Array; model: Uint8Array }) {
    if (typeof line !== "string") {
      engine = await MiniEngine.create(line.wasm);
      check(engine.loadModel(line.model));
      check(engine.request({ command: "configure", threads: 1, hash_mb: 16 }));
    } else if (line === "usi") {
      postMessage("option name MultiPV type spin default 1 min 1 max 8");
      postMessage("usiok");
    } else if (line.startsWith("setoption name MultiPV value ")) {
      multiPV = Number(line.split(" ").at(-1));
    } else if (line === "isready") postMessage("readyok");
    else if (line.startsWith("position ")) {
      const [base, trail] = line.slice(9).split(" moves ");
      const sfen = base.startsWith("sfen ") ? base.slice(5) : base;
      check(
        engine.request({ command: "set_position", sfen, moves: trail ? trail.split(" ") : [] }),
      );
    } else if (line.startsWith("go ")) {
      const ms = Number(line.match(/(?:byoyomi|movetime) (\d+)/)![1]);
      const depth = Number(line.match(/depth (\d+)/)?.[1] ?? 64);
      const r = check(
        engine.request({ command: "search", depth, movetime_ms: ms, multi_pv: multiPV }),
      )!;
      const lines: [number, string[]][] = [[r.score, r.pv], ...r.alternatives];
      // With selective search a later unrestricted score can exceed an earlier one.
      lines.sort(([a], [b]) => b - a);
      for (const [index, [score, pv]] of lines.entries()) {
        // The engine reserves scores above its maximum NNUE evaluation for forced wins.
        const value =
          multiPV > 1 && Math.abs(score) > 31753
            ? "mate " + Math.sign(score) * (32000 - Math.abs(score))
            : "cp " + score;
        postMessage(
          "info depth " +
            r.depth +
            " multipv " +
            (index + 1) +
            " time " +
            r.elapsed_ms +
            " nodes " +
            r.nodes +
            " score " +
            value +
            " pv " +
            pv.join(" "),
        );
      }
      const [best, ponder] = r.alternatives.length ? lines[0][1] : [r.bestmove, r.ponder];
      postMessage("bestmove " + (best || "resign") + (ponder ? " ponder " + ponder : ""));
    }
  }
  globalThis.onmessage = (e) => {
    commands = commands
      .then(() => execute(e.data))
      .catch((error) => postMessage({ error: error.message }));
  };
}
