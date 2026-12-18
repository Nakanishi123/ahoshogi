import assert from "node:assert/strict";
import test from "node:test";
import { actionLabel } from "../demo/mahjong/action-label.js";

test("暗槓は pai がなくても使った牌を表示する", () => {
  assert.equal(
    actionLabel({ mjai: { type: "ankan", consumed: ["E", "E", "E", "E"] } }),
    "暗槓：東",
  );
});

test("同じ捨て牌への鳴きでも、手牌の組み合わせを区別できる", () => {
  const label = (type, pai, consumed) => actionLabel({ mjai: { type, pai, consumed } });
  assert.equal(label("chi", "5m", ["3m", "4m"]), "チー：5萬（3萬・4萬）");
  assert.equal(label("chi", "5m", ["4m", "6m"]), "チー：5萬（4萬・6萬）");
  assert.equal(label("pon", "5p", ["5p", "5p"]), "ポン：5筒（5筒・5筒）");
  assert.equal(label("pon", "5p", ["5p", "5pr"]), "ポン：5筒（5筒・赤5筒）");
});

test("単独の打牌とMJAIのない候補は元の表示を保つ", () => {
  assert.equal(actionLabel({ mjai: { type: "dahai", pai: "5sr" } }), "打牌：赤5索");
  assert.equal(actionLabel({ label: "他の候補" }), "他の候補");
});
