import type {
  Backend,
  EngineOptions,
  Engine,
  SearchInfo,
  SearchResult,
  SearchOptions,
  UsiWorker,
} from "./types.js";
import type { Position } from "tsshogi";
import { builtin, loadModel } from "./models.js";
import { parseInfo, positionCommand } from "./usi.js";
import { chooseLine, preset, type Skill } from "./skill.js";
import { guardMove } from "./tactics.js";
export { levels, skillLevels } from "./skill.js";
export { models, loadModel } from "./models.js";
export type * from "./types.js";
export * from "./reversi/index.js";

/** Load the bundled YaneuraOu backend only when selected. */
export const yaneuraou: Backend = async (options) => {
  const backend = await import("#yaneuraou");
  return backend.yaneuraou(options);
};

interface Job {
  board: Position;
  info: SearchInfo;
  limits: Skill;
  lines: Map<number, SearchInfo>;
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
  maxPV: number;
  multiPV: number;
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
  random = Math.random,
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
    const session: Session = { ready, reject: rejectReady, maxPV: 1, multiPV: 1 };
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
        if (text.startsWith("option name MultiPV ")) {
          session.maxPV = Number(text.match(/\bmax (\d+)/)?.[1] ?? 8) || 1;
        } else if (text === "usiok") {
          session.worker!.send("isready");
        } else if (text === "readyok") {
          session.worker!.send("usinewgame");
          resolveReady();
        } else if (active && active.started !== undefined && text.startsWith("info ")) {
          const update = parseInfo(text);
          if (Object.keys(update).length) {
            const rank = update.multiPV ?? 1;
            const info =
              rank === 1 ? Object.assign(active.info, update) : { ...emptyInfo(), ...update };
            if (session.multiPV > 1 && update.pv?.length) {
              if (rank === 1) active.lines.clear();
              else active.lines.delete(rank);
              if (
                update.depth &&
                (update.score != null || update.mate != null) &&
                !/\b(?:lowerbound|upperbound)\b/.test(text)
              ) {
                const move = active.board.createMoveByUSI(update.pv[0]);
                if (move && active.board.isValidMove(move)) active.lines.set(rank, { ...info });
              }
            }
            active.onInfo?.({ ...info, pv: [...info.pv] });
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
          const best = { ...info, bestMove, ponder };
          if (job.limits.candidates === 1) return finish(job, null, best);
          if (best.pv.length && best.pv[0] !== bestMove) {
            // A time cutoff can change the final move after the last info line.
            best.pv = [bestMove];
            best.score = best.mate = null;
            best.multiPV = undefined;
          }
          const selected = chooseLine(best, job.lines, job.limits, random);
          guardMove(job.board, best, selected, job.lines, () => active !== job).then(
            (result) => finish(job, null, result),
            (error) => finish(job, error),
          );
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
        const job: Job = {
          resolve,
          reject,
          signal,
          board,
          limits,
          lines: new Map(),
          onInfo,
          info: emptyInfo(),
          abort: stop,
        };
        signal?.addEventListener("abort", stop, { once: true });
        active = job;
        connect()
          .then(() => {
            if (active !== job) return;
            job.started = performance.now();
            job.timer = setTimeout(() => finish(job, Error("Search timed out")), ms + 10000);
            const session = connection!;
            const worker = session.worker!;
            const width =
              limits.candidates === 1 ? 1 : Math.min(session.maxPV, Math.max(4, limits.candidates));
            if (session.multiPV !== width) {
              worker.send("setoption name MultiPV value " + width);
              session.multiPV = width;
            }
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
