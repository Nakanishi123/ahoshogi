// Direct ABI smoke test. The board oracle below does not use the Rust bitboard rules.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const binary = await readFile(new URL("../../.work/engines/reversi/engine.wasm", import.meta.url));
const weights = await readFile(new URL("./model.bin", import.meta.url));
assert.equal(
  createHash("sha256").update(weights).digest("hex"),
  "2816aa354dc3621aa73e8fc05771845efef82a7848c0d3719c8b0f8e026e6326",
);
let stop = () => 0;
const { instance } = await WebAssembly.instantiate(binary, {
  env: { reversi_should_stop: () => stop() },
});
const w = instance.exports;
assert.equal(w.model_len(), weights.length, "model buffer capacity");
new Uint8Array(w.memory.buffer, w.model_ptr(), weights.length).set(weights);
assert.equal(w.model_load(weights.length - 1), 0, "reject truncated length");
assert.equal(w.model_load(weights.length), 1);

const range = Array.from({ length: 64 }, (_, i) => i);
const unsigned = (x) => BigInt.asUintN(64, x);
const bit = (i) => 1n << BigInt(i);
const initial = () => range.map((i) => ([28, 35].includes(i) ? 1 : [27, 36].includes(i) ? -1 : 0));
const encode = (board, side) =>
  range.reduce((mask, i) => (board[i] === side ? mask | bit(i) : mask), 0n);

function flips(board, side, square) {
  if (board[square] !== 0) return [];
  const all = [];
  for (let sy = -1; sy <= 1; sy++) {
    for (let sx = -1; sx <= 1; sx++) {
      if (sx === 0 && sy === 0) continue;
      let y = Math.floor(square / 8) + sy;
      let x = (square % 8) + sx;
      const ray = [];
      while (y >= 0 && y < 8 && x >= 0 && x < 8) {
        const i = 8 * y + x;
        if (board[i] === side) all.push(...ray);
        if (board[i] !== -side) break;
        ray.push(i);
        y += sy;
        x += sx;
      }
    }
  }
  return all;
}

const available = (board, side) => range.filter((i) => flips(board, side, i).length);
function play(board, side, move) {
  const next = [...board];
  for (const i of flips(board, side, move)) next[i] = side;
  next[move] = side;
  return next;
}

function exact(board, side) {
  const ms = available(board, side);
  if (ms.length === 0) {
    if (available(board, -side).length !== 0) return -exact(board, -side);
    return side * board.reduce((sum, square) => sum + square, 0);
  }
  return Math.max(...ms.map((i) => -exact(play(board, side, i), -side)));
}

const original = initial();
const black = encode(original, 1);
const white = encode(original, -1);
assert.equal(w.evaluate(black, white), 2.825199604034424);
assert.equal(w.search(black, white, 3, 4), 19);
assert.equal(w.last_nodes(), 4);
assert.equal(w.last_depth(), 0);
assert.equal(w.last_exact(), 0);
stop = () => 1;
assert.equal(w.search(black, white, 5, 0), 19);
assert.equal(w.last_depth(), 0);
assert.equal(w.last_nodes(), 0);
stop = () => 0;

let rng = 48340;
let exactCases = 0;
for (let game = 0; game < 16; game++) {
  let board = initial();
  let side = 1;
  while (true) {
    const possible = available(board, side);
    const p = encode(board, side);
    const o = encode(board, -side);
    assert.equal(
      unsigned(w.legal(p, o)),
      possible.reduce((m, i) => m | bit(i), 0n),
    );
    const empty = board.filter((square) => square === 0).length;
    if (empty <= 6) {
      const result = w.search(p, o, Math.max(1, empty), 100_000);
      assert.ok(possible.length ? possible.includes(result) : result === -1);
      assert.equal(w.last_exact(), 1, "small exhaustive endgames complete under the node cap");
      assert.equal(w.last_score(), exact(board, side));
      if (result >= 0) assert.equal(w.last_score(), -exact(play(board, side, result), -side));
      exactCases++;
      break;
    }
    if (possible.length === 0) {
      if (available(board, -side).length === 0) break;
    } else {
      rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
      const move = possible[rng % possible.length];
      assert.equal(
        unsigned(w.flips(p, o, move)),
        flips(board, side, move).reduce((m, i) => m | bit(i), 0n),
      );
      board = play(board, side, move);
    }
    side = -side;
  }
}

assert.ok(exactCases >= 12);
console.log(
  `Raw WASM checks passed: ${exactCases} independently solved endgames, stop and node caps, 16 game replays.`,
);
