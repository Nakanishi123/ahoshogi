import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EastGame } from "../demo/mahjong/cpu/game.js";
import { beginner, mikiriPlayer } from "../demo/mahjong/cpu/players.js";
import { createSessions } from "../demo/mahjong/cpu/sessions.js";
import { fixedWall, randomSource } from "./mahjong-fixture.js";

const sessions = await createSessions(
  readFileSync("dist/mahjong/models/four-q4.mikiriq"),
  [0, 1, 2, 3],
);
const levels = ["beginner", "normal", "strong", "beginner"];
const results = {};
try {
  const start = Number(process.argv[2] ?? 1);
  const count = Number(process.argv[3] ?? 1);
  for (let seed = start; seed < start + count; seed++) {
    for (let offset = 0; offset < 4; offset++) {
      const lineup = levels.map((_, i) => levels[(i + offset) % 4]);
      const players = lineup.map((level, i) =>
        level === "beginner"
          ? beginner
          : mikiriPlayer(level, (events) => sessions.feed(i, events), randomSource(seed * 17 + i)),
      );
      const { scores, ranks } = await new EastGame(fixedWall(seed)).play(players, 0);
      assert.equal(
        scores.reduce((a, b) => a + b, 0),
        100000,
      );
      assert.deepEqual([...ranks].sort(), [1, 2, 3, 4]);
      console.log(JSON.stringify({ seed, offset, lineup, scores, ranks }));
      lineup.forEach((level, i) => {
        const r = (results[level] ??= { ranks: [0, 0, 0, 0], total: 0, count: 0 });
        r.ranks[ranks[i] - 1]++;
        r.total += ranks[i];
        r.mean = r.total / ++r.count;
      });
    }
  }
  console.table(
    Object.entries(results).map(([level, r]) => ({
      level,
      games: r.count,
      first: r.ranks[0],
      second: r.ranks[1],
      third: r.ranks[2],
      fourth: r.ranks[3],
      mean: r.mean,
    })),
  );
} finally {
  sessions.close();
}
