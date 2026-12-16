import test from "node:test";
import assert from "node:assert/strict";
import { builtin, loadModel } from "../dist/models.js";
import { parseInfo } from "../dist/usi.js";

for (const scaled of [false, true]) {
  test(
    "built-in MultiPV returns distinct, ranked lines and resets, scaled=" + scaled,
    async (t) => {
      let resolve, reject;
      const worker = await builtin(
        {
          model: await loadModel(scaled ? "chinpansy1.3" : "chinpansy3"),
          onLine: (line) => resolve(line),
          onError: (error) => reject(error),
        },
        scaled,
      );
      t.after(() => worker.terminate());
      for (const width of [8, 1]) {
        const lines = [];
        const best = await new Promise((ok, fail) => {
          resolve = (line) => {
            if (line.startsWith("info ")) lines.push(parseInfo(line));
            if (line.startsWith("bestmove ")) ok(line.split(" ")[1]);
          };
          reject = fail;
          worker.send("setoption name MultiPV value " + width);
          worker.send("position startpos");
          worker.send("go movetime 2000 depth 3");
        });
        assert.equal(lines.length, width);
        assert.equal(new Set(lines.map((line) => line.pv[0])).size, width);
        assert.equal(lines[0].pv[0], best);
        for (const [i, line] of lines.entries()) {
          assert.equal(line.depth, 3);
          if (i) assert.ok(line.score <= lines[i - 1].score);
        }
      }
    },
  );
}
