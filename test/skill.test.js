import assert from "node:assert/strict";
import test from "node:test";
import { createEngine, levels, skillLevels } from "ahoshogi";
import { yaneuraou } from "../packages/yaneuraou/dist/node.js";

function scripted(lines, options = {}) {
  const commands = [];
  const backend = ({ onLine }) => ({
    send(command) {
      commands.push(command);
      if (command === "usi") {
        onLine("option name MultiPV type spin default 1 min 1 max 8");
        onLine("usiok");
      }
      if (command === "isready") onLine("readyok");
      if (command.startsWith("go ")) for (const line of lines) onLine(line);
    },
    terminate() {},
  });
  return {
    commands,
    engine: createEngine({ level: 1, random: () => 0.999999, ...options, backend }),
  };
}
const first = "info depth 3 multipv 1 score cp 100 nodes 99 time 10 pv 7g7f 8c8d";
const second = "info depth 3 multipv 2 score cp 80 nodes 99 time 10 pv 2g2f 3c3d";
const best = "bestmove 7g7f ponder 8c8d";

test("named presets, numeric levels, per-move overrides and restoring single PV", async (t) => {
  assert.deepEqual(
    Object.values(levels),
    [1, 5, 8, 10].map((n) => skillLevels[n]),
  );
  const script = scripted([first, second, best]);
  const e = await script.engine;
  t.after(() => e.dispose());
  for (let level = 1; level <= 10; level++) {
    const result = await e.search({ level });
    assert.equal(result.bestMove, level <= 8 ? "2g2f" : "7g7f");
  }
  assert.deepEqual(
    script.commands.filter((line) => line.startsWith("setoption")),
    [8, 6, 4, 1].map((n) => "setoption name MultiPV value " + n),
  );
  assert.equal(script.commands.at(-1), "go btime 0 wtime 0 byoyomi 10000");
  const r = await e.search({ timeMs: 32 });
  assert.equal(script.commands.at(-1), "go movetime 32 depth 3");
  assert.deepEqual(
    [r.bestMove, r.ponder, r.score, r.multiPV, r.pv],
    ["2g2f", "3c3d", 80, 2, ["2g2f", "3c3d"]],
  );
  for (const level of [0, -1, 1.5, 11, "2", null])
    await assert.rejects(e.search({ level }), /Unknown level/);
});

test("sampling favours better scores, and excludes unsafe or incomparable lines", async (t) => {
  let draw = 0.6;
  const lines = [first, second, best];
  const e = await scripted(lines, { random: () => draw }).engine;
  t.after(() => e.dispose());
  assert.equal((await e.search()).bestMove, "2g2f");
  assert.equal((await e.search({ level: 5 })).bestMove, "7g7f");
  draw = 0.999999;
  for (const other of [
    second.replace("cp 80", "cp -51"),
    second.replace("cp 80", "mate -2"),
    second.replace("80", "80 upperbound"),
    second.replace("80", "80 lowerbound"),
    second.replace("depth 3", "depth 2"),
    second.replace("2g2f", "2g2e"),
    second.replace("2g2f", "7g7f"),
  ]) {
    lines[1] = other;
    const result = await e.search();
    assert.equal(result.bestMove, "7g7f");
    assert.equal(result.score, 100);
    assert.equal(result.ponder, "8c8d");
  }
  lines.splice(0, 2, first, second, first.replace("depth 3", "depth 4"));
  assert.equal((await e.search()).bestMove, "7g7f");
  lines.splice(0, 3, first.replace("cp 100", "mate 5"), second);
  assert.equal((await e.search()).mate, 5);
  lines.splice(0, 2, first.replace("cp 100", "cp 700"), second.replace("cp 80", "cp 645"));
  assert.equal((await e.search()).bestMove, "7g7f");
  lines.splice(0, 2, first, second);
  draw = 1;
  await assert.rejects(e.search(), /random/);
  assert.equal((await e.search({ level: "max" })).bestMove, "7g7f");
});

const defence = "l1R2+B1nl/7s1/p4s2k/3p2p1p/2p2p1N1/6P1P/P+p5R1/7K1/L7L w B3G2SN4Pgn4p 172";
const declare = "9/2+L6/2K1+S4/1P1N3sg/P5g+b1/2P5P/+ln+b+r2k2/1s1p2+p2/2grP1+n2 w 11Pgsn2l 304";
const mate = "4B3l/2+P2nR2/3g2Gpk/pn2pGp1p/5p1P1/PP4N1P/9/2KLS4/L6RL b G3S5Pbn2p 145";

test("a sampled move cannot give away mate in one, even if the safe move was not searched", async (t) => {
  const lines = [
    "info depth 3 multipv 1 score cp 50 pv 1c2d",
    "info depth 3 multipv 2 score cp 49 pv 1c1b",
    "bestmove 1c2d",
  ];
  const e = await scripted(lines).engine;
  t.after(() => e.dispose());
  assert.equal((await e.search({ position: defence })).bestMove, "1c2d");
  lines.splice(0, 3, "info depth 1 score cp 50 pv 1c1b 2c1d", "bestmove 1c1b ponder 2c1d");
  const saved = await e.search({ position: defence });
  assert.deepEqual(
    [saved.bestMove, saved.score, saved.pv, saved.ponder],
    ["1c2d", null, ["1c2d"], undefined],
  );
  lines.splice(0, 2, "bestmove resign");
  assert.equal((await e.search({ position: declare })).bestMove, "win");
  const win = await e.search({ position: mate });
  assert.equal(win.bestMove, "3b2b+");
  assert.equal(win.mate, 1);
  assert.equal((await e.search({ position: mate, level: 10 })).bestMove, "resign");
});

test("rejects an opponent declaration and uses a scored defence before an unsearched move", async (t) => {
  const position = "9/2+L6/2K1+S4/1P1N3s1/P5g+b1/2P5P/+ln+b+r2k2/1s1p2+p2/2grP1+n2 b G11Pgsn2l 303";
  const e = await scripted([
    "info depth 3 multipv 1 score cp 50 pv 7b8a",
    "info depth 3 multipv 2 score cp -200 pv G*2g",
    "bestmove 7b8a",
  ]).engine;
  t.after(() => e.dispose());
  const r = await e.search({ position });
  assert.equal(r.bestMove, "G*2g");
  assert.equal(r.score, -200);
  assert.equal(r.multiPV, 2);
});

test("an interrupted search never borrows a score from a different move", async (t) => {
  const e = await scripted([first, second, "bestmove 6i7h"]).engine;
  t.after(() => e.dispose());
  const r = await e.search();
  assert.deepEqual([r.bestMove, r.score, r.pv, r.multiPV], ["6i7h", null, ["6i7h"], undefined]);
});

for (const [label, backend] of [
  ["MIT", undefined],
  ["GPL", yaneuraou],
]) {
  test(label + " selects a ranked line with matching PV and preserves tactics", async (t) => {
    const e = await createEngine({ level: 1, backend, random: () => 0.999999 });
    t.after(() => e.dispose());
    const lines = new Map();
    const r = await e.search({
      timeMs: 2000,
      onInfo: (i) => {
        lines.set(i.multiPV, i);
      },
    });
    assert.ok(r.multiPV > 1);
    const chosen = lines.get(r.multiPV);
    assert.deepEqual(r.pv, chosen.pv);
    assert.equal(r.score, chosen.score);
    assert.equal(r.bestMove, r.pv[0]);
    assert.equal(r.ponder, r.pv[1]);
    for (const [position, expected] of [
      [mate, "3b2b+"],
      [defence, "1c2d"],
      [declare, "win"],
    ]) {
      assert.equal((await e.search({ position })).bestMove, expected);
    }
  });
}
