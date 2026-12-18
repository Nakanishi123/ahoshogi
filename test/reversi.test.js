import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { spawn } from "../dist/reversi/node.js";
import {
  createReversiEngine,
  initialReversiPosition,
  playReversi,
  reversiLegalMoves,
} from "../dist/reversi/index.js";

const FULL = (1n << 64n) - 1n;
const mustPass = { black: FULL ^ 3n, white: 2n, turn: "white" };
const finished = { black: FULL, white: 0n, turn: "white" };

test("Reversi board uses a1=0, places a stone, and flips its capture", () => {
  const start = initialReversiPosition();
  assert.deepEqual(reversiLegalMoves(start), [19, 26, 37, 44]);
  const next = playReversi(start, 19);
  assert.equal(next.black, start.black | (1n << 19n) | (1n << 27n));
  assert.equal(next.white, 1n << 36n);
  assert.equal(next.turn, "white");
  assert.deepEqual(reversiLegalMoves(next), [18, 20, 34]);
  assert.deepEqual(start, initialReversiPosition(), "input is not changed");
});

test("Reversi rules perft agrees with standard initial position through depth five", () => {
  function perft(position, depth) {
    if (!depth) return 1;
    const moves = reversiLegalMoves(position);
    if (!moves.length) {
      const other = { ...position, turn: position.turn === "black" ? "white" : "black" };
      return reversiLegalMoves(other).length ? perft(playReversi(position, null), depth - 1) : 1;
    }
    return moves.reduce((count, move) => count + perft(playReversi(position, move), depth - 1), 0);
  }
  assert.deepEqual(
    Array.from({ length: 5 }, (_, i) => perft(initialReversiPosition(), i + 1)),
    [4, 12, 56, 244, 1396],
  );
});

test("Reversi distinguishes forced pass, game over, and illegal inputs", () => {
  const start = initialReversiPosition();
  assert.deepEqual(reversiLegalMoves(mustPass), []);
  const resumed = playReversi(mustPass, null);
  assert.equal(resumed.turn, "black");
  assert.deepEqual(reversiLegalMoves(resumed), [0]);
  assert.deepEqual(playReversi(resumed, 0), finished);
  assert.deepEqual(reversiLegalMoves(finished), []);
  assert.throws(() => playReversi(finished, null), /game is over/);
  assert.throws(() => playReversi(start, null), /Cannot pass/);
  assert.throws(() => playReversi(start, 0), /Illegal Reversi move/);
  for (const move of [-1, 64, 1.5, NaN]) assert.throws(() => playReversi(start, move), /square/);
  for (const pos of [
    { ...start, white: start.black },
    { ...start, black: -1n },
    { ...start, black: 1n << 64n },
    { ...start, black: 1 },
    { ...start, turn: "Blue" },
  ]) {
    assert.throws(() => reversiLegalMoves(pos), /Invalid Reversi position/);
  }
});

test("Reversi WASM worker searches a normal position, passes, and reports exact final scores", async () => {
  const engine = await createReversiEngine();
  try {
    const start = initialReversiPosition();
    const [opening, pass, terminal, winning, earlyTerminal] = await Promise.all([
      engine.search({ position: start, depth: 4 }),
      engine.search({ position: mustPass, depth: 1 }),
      engine.search({ position: finished, depth: 4 }),
      engine.search({ position: playReversi(mustPass, null), depth: 1 }),
      engine.search({ position: { black: 7n, white: 0n, turn: "black" }, depth: 2 }),
    ]);
    assert.equal(opening.move, 19);
    assert.ok(Math.abs(opening.score - 3.61697) < 1e-4, "known 131 KB evaluator score");
    assert.equal(opening.depth, 4);
    assert.equal(opening.exact, false);
    assert.ok(opening.nodes > 4 && Number.isFinite(opening.score));
    assert.equal(pass.move, null);
    assert.equal(pass.score, -64);
    assert.equal(pass.exact, true);
    assert.equal(terminal.move, null);
    assert.equal(terminal.score, -64);
    assert.equal(terminal.exact, true);
    assert.equal(winning.move, 0);
    assert.equal(winning.score, 64);
    assert.equal(winning.exact, true);
    assert.equal(earlyTerminal.move, null);
    assert.equal(earlyTerminal.score, 3, "empty squares do not count toward the disc difference");
    assert.equal(earlyTerminal.exact, true);
    const timed = await engine.search({ position: start, timeMs: 1 });
    assert.ok(reversiLegalMoves(start).includes(timed.move));
    assert.equal(timed.exact, false);
    const capped = await engine.search({ position: start, depth: 64, nodeLimit: 16 });
    assert.ok(reversiLegalMoves(start).includes(capped.move));
    assert.ok(capped.nodes <= 16);
    assert.equal(capped.exact, false);
    await assert.rejects(engine.search({ position: start, depth: 0 }), /depth/);
    await assert.rejects(engine.search({ position: start, timeMs: Infinity }), /timeMs/);
    await assert.rejects(engine.search({ position: start, nodeLimit: -1 }), /nodeLimit/);
    await assert.rejects(
      engine.search({ position: { ...start, black: 1n << 64n } }),
      /Invalid Reversi position/,
    );
  } finally {
    engine.dispose();
  }
});

test("Reversi engine disposes queued work and rejects later searches", async () => {
  const engine = await createReversiEngine();
  const position = initialReversiPosition();
  const rejected = assert.rejects(engine.search({ position, depth: 16 }), /disposed/);
  engine.dispose();
  engine.dispose();
  await rejected;
  await assert.rejects(engine.search({ position }), /disposed/);
});

test(
  "Reversi worker rejects weights with the wrong size before loading",
  { timeout: 5000 },
  async (t) => {
    const wasm = readFileSync(new URL("../.work/engines/reversi/engine.wasm", import.meta.url));
    const length = readFileSync(new URL("../engine/reversi/model.bin", import.meta.url)).length;
    const answer = await new Promise((resolve, reject) => {
      const transport = spawn(resolve, reject);
      t.after(() => transport.terminate());
      transport.send({ type: "init", id: 1, wasm, model: new Uint8Array(length + 1) });
    });
    assert.deepEqual(answer, { id: 1, ok: false, error: "Invalid Reversi model length" });
  },
);
