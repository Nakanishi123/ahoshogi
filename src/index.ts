import type {
  Backend,
  EngineOptions,
  Engine,
  Level,
  SearchInfo,
  SearchResult,
  SearchOptions,
  UsiWorker,
} from "./types.js";
import type { Position } from "tsshogi";
import { builtin, loadModel } from "./models.js";
import { parseInfo, positionCommand } from "./usi.js";
export { models, loadModel } from "./models.js";
export type * from "./types.js";

interface Job {
  board: Position;
  info: SearchInfo;
  onInfo?: SearchOptions["onInfo"];
  resolve: (result: SearchResult) => void;
  reject: (reason: unknown) => void;
  abort: () => void;
  started?: number;
  timer?: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
}
interface Session {
  worker?: UsiWorker;
  reject: (reason: unknown) => void;
  ready: Promise<void>;
}

export const levels = Object.freeze({
  easy: Object.freeze({ depth: 1, timeMs: 100 }),
  normal: Object.freeze({ depth: 4, timeMs: 350 }),
  hard: Object.freeze({ depth: 8, timeMs: 1500 }),
  max: Object.freeze({ depth: 64, timeMs: 10000 }),
});

function preset(name: Level) {
  if (!Object.hasOwn(levels, name)) throw new RangeError("Unknown level: " + name);
  return levels[name];
}
function aborted() {
  const e = new Error("Search cancelled");
  e.name = "AbortError";
  return e;
}
function emptyInfo(): SearchInfo {
  return { score: null, mate: null, depth: 0, nodes: 0, nps: 0, elapsedMs: 0, pv: [] };
}

export async function createEngine({
  model = "chinpansy3",
  level = "max",
  backend,
}: EngineOptions = {}): Promise<Engine> {
  preset(level);
  const weights = await loadModel(model);
  const start: Backend = backend ?? ((args) => builtin(args, model === "chinpansy1.3"));
  let disposed = false;
  let connection: Session | undefined;
  let active: Job | undefined;

  function close() {
    const old = connection;
    connection = undefined;
    if (old) {
      old.worker?.terminate();
      old.reject(aborted());
    }
  }

  function finish(job: Job, error: unknown, result?: SearchResult) {
    if (active !== job) return;
    active = undefined;
    clearTimeout(job.timer);
    job.signal?.removeEventListener("abort", job.abort);
    if (error) {
      close();
      job.reject(error);
    } else job.resolve(result!);
  }

  async function connect() {
    if (connection) return connection.ready;
    let resolveReady!: () => void;
    let rejectReady!: (error: unknown) => void;
    const ready = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const session: Session = { ready, reject: rejectReady };
    connection = session;
    const timer = setTimeout(() => fail(new Error("Engine initialization timed out")), 30000);
    function fail(error: unknown) {
      if (connection !== session) return;
      session.reject(error);
      if (active) finish(active, error);
      else close();
    }
    function onLine(line: string) {
      if (connection !== session) return;
      try {
        const text = line.trim();
        if (text === "usiok") {
          session.worker!.send("isready");
        } else if (text === "readyok") {
          session.worker!.send("usinewgame");
          resolveReady();
        } else if (active && active.started !== undefined && text.startsWith("info ")) {
          const update = parseInfo(text);
          if (Object.keys(update).length) {
            Object.assign(active.info, update);
            active.onInfo?.({ ...active.info, pv: [...active.info.pv] });
          }
        } else if (active && active.started !== undefined && text.startsWith("bestmove ")) {
          const [, bestMove, , ponder] = text.split(/\s+/);
          const job = active;
          if (!["win", "resign"].includes(bestMove)) {
            const move = job.board.createMoveByUSI(bestMove);
            if (!move || !job.board.isValidMove(move))
              throw Error("Illegal engine move: " + bestMove);
          }
          const info = job.info;
          if (!info.elapsedMs) info.elapsedMs = Math.round(performance.now() - job.started!);
          if (!info.nps && info.elapsedMs)
            info.nps = Math.round((1000 * info.nodes) / info.elapsedMs);
          finish(job, null, { ...info, bestMove, ponder });
        }
      } catch (e) {
        fail(e);
      }
    }
    Promise.resolve()
      .then(() => start({ model: weights.slice(), onLine, onError: fail }))
      .then((worker) => {
        if (connection !== session) {
          worker.terminate();
          return;
        }
        session.worker = worker;
        worker.send("usi");
      })
      .catch(fail);
    try {
      await session.ready;
    } finally {
      clearTimeout(timer);
    }
  }

  function stop() {
    if (active) finish(active, aborted());
  }
  await connect();
  return {
    async search({
      position = "startpos",
      moves = [],
      level: requested = level,
      timeMs,
      signal,
      onInfo,
    } = {}) {
      if (disposed) throw Error("Engine is disposed");
      if (active) throw Error("A search is already running");
      const limits = preset(requested);
      const ms = timeMs ?? limits.timeMs;
      if (!Number.isSafeInteger(ms) || ms < 1 || ms > 3600000)
        throw new RangeError("timeMs must be 1..3600000");
      if (signal?.aborted) throw aborted();
      const { cmd, board } = positionCommand(position, moves);
      return new Promise<SearchResult>((resolve, reject) => {
        const job: Job = { resolve, reject, signal, board, onInfo, info: emptyInfo(), abort: stop };
        signal?.addEventListener("abort", stop, { once: true });
        active = job;
        connect()
          .then(() => {
            if (active !== job) return;
            job.started = performance.now();
            job.timer = setTimeout(() => finish(job, Error("Search timed out")), ms + 10000);
            const worker = connection!.worker!;
            worker.send(cmd);
            const go =
              limits.depth === 64
                ? "go btime 0 wtime 0 byoyomi " + ms
                : "go movetime " + ms + " depth " + limits.depth;
            worker.send(go);
          })
          .catch((e) => finish(job, e));
      });
    },
    stop,
    dispose() {
      disposed = true;
      stop();
      close();
    },
  };
}
