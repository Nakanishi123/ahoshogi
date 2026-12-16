import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { Position } from "tsshogi";
import { createEngine, levels, loadModel, models } from "ahoshogi";
import { yaneuraou } from "../packages/yaneuraou/dist/node.js";

const digests = {
  chinpansy3: "dbd2aded4686f35c45a49764bfddd4e6c685ab0686e0426292a7a85a1d6bfc40",
  "chinpansy1.3": "dc8f7d4709463f78941731e14de0f65f73941efb2985ab888a5380902dd8672a",
  "11mini": "304a5a2b0eaeea740033d3ac166df7f824f68482f035b5a0ed92387e6a4fda87",
  "11micro": "69f2a03347882bd375340e3382c1178b1824524134daaa56eb037849c12a3e9a",
};
test("four distinct models and independent byte copies", async () => {
  assert.deepEqual(models, Object.keys(digests));
  for (const name of models) {
    const bytes = await loadModel(name);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digests[name]);
  }
  const model = await loadModel();
  const e = await createEngine({ model });
  e.dispose();
  assert.equal(model.byteLength, 4867714);
  await assert.rejects(createEngine({ model: "unknown" }), /Unknown model/);
  await assert.rejects(loadModel(new Uint8Array(4)), /KA2/);
});

for (const [label, backend] of [
  ["MIT", undefined],
  ["GPL", yaneuraou],
]) {
  for (const model of models) {
    test(label + " / " + model + " returns legal moves at each level", async (t) => {
      const engine = await createEngine({ backend, model, level: "easy" });
      t.after(() => engine.dispose());
      const position = new Position();
      const moves = [];
      for (const level of Object.keys(levels)) {
        const updates = [];
        const result = await engine.search({
          level,
          moves,
          timeMs: 250,
          onInfo: (info) => updates.push(info),
        });
        const move = position.createMoveByUSI(result.bestMove);
        assert.ok(move && position.doMove(move));
        assert.ok(updates.length > 0);
        assert.equal(result.bestMove, result.pv[0]);
        if (level === "max") assert.ok(updates.every((line) => (line.multiPV ?? 1) === 1));
        assert.ok(result.nodes > 0 && result.depth > 0);
        if (level !== "max") assert.ok(result.depth <= levels[level].depth);
        moves.push(result.bestMove);
      }
      const r = await engine.search({ position: position.sfen });
      assert.ok(r.depth >= 1 && r.depth <= levels.easy.depth);
      assert.ok(position.isValidMove(position.createMoveByUSI(r.bestMove)));
    });
  }
  test(label + " cancellation, disposal, recovery", async () => {
    const e = await createEngine({ backend });
    try {
      const controller = new AbortController();
      const pending = e.search({ signal: controller.signal });
      await assert.rejects(e.search(), /already running/);
      setTimeout(() => controller.abort(), 40);
      await assert.rejects(pending, { name: "AbortError" });
      const stopped = e.search();
      e.stop();
      await assert.rejects(stopped, { name: "AbortError" });
      assert.ok((await e.search({ level: "easy" })).bestMove);
      await assert.rejects(e.search({ moves: ["8c8d"] }), /Illegal move/);
      await assert.rejects(e.search({ position: "startpos\nquit" }), /Invalid SFEN/);
      await assert.rejects(e.search({ moves: ["7g7f\nquit"] }), /Invalid USI/);
      await assert.rejects(e.search({ level: "medium" }), /Unknown level/);
      await assert.rejects(e.search({ timeMs: 0 }), /timeMs/);
      const end = e.search();
      e.dispose();
      await assert.rejects(end, { name: "AbortError" });
      await assert.rejects(e.search(), /disposed/);
    } finally {
      e.dispose();
    }
  });
}

test("external USI backend is replaceable", async () => {
  const inputs = [];
  const engine = await createEngine({
    backend: ({ onLine }) => ({
      send(line) {
        inputs.push(line);
        if (line === "usi") onLine("usiok");
        if (line === "isready") onLine("readyok");
        if (line.startsWith("go ")) {
          onLine("info depth 10 score mate -5 nodes 222 pv 7g7f 8c8d");
          onLine("bestmove 7g7f ponder 8c8d");
        }
      },
      terminate() {},
    }),
  });
  const r = await engine.search();
  assert.equal(r.mate, -5);
  assert.equal(r.ponder, "8c8d");
  assert.equal(r.score, null);
  assert.equal(inputs.at(-1), "go btime 0 wtime 0 byoyomi 10000");
  engine.dispose();
});
