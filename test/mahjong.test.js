import assert from "node:assert/strict";
import test from "node:test";
import { createMahjongEngine } from "ahoshogi/mahjong";

function fixture(variant) {
  const count = variant === "three" ? 3 : 4;
  return [
    { type: "start_game" },
    {
      type: "start_kyoku",
      bakaze: "E",
      dora_marker: "1p",
      kyoku: 1,
      honba: 0,
      kyotaku: 0,
      oya: 0,
      scores: Array(count).fill(count === 3 ? 35000 : 25000),
      tehais: [
        ["E", "E", "P", "3s", "7p", "9m", "6p", "C", "7p", "F", "6p", "4s", "C"],
        ...Array.from({ length: count - 1 }, () => Array(13).fill("?")),
      ],
    },
    { type: "tsumo", actor: 0, pai: "5p" },
  ];
}

for (const bits of [2, 4, 8]) {
  test(`麻雀の公開サブパスから同梱Q${bits}をオフラインで読み、着手を返す`, async () => {
    for (const variant of ["three", "four", "fourH"]) {
      const engine = await createMahjongEngine({
        variant,
        bits,
        onDownloadProgress: () => assert.fail("同梱モデルにネットワークは不要です"),
      });
      try {
        const result = await engine.feed(fixture(variant), { withOutcome: true });
        assert.equal(engine.backend, "wasm");
        assert.equal(result.acted, true);
        assert.equal(result.reply.actor, 0);
        assert.equal(result.value_probs?.length, 64);
        assert.equal(result.top_k.length, 3);
        assert.equal(result.reply.type, "dahai");
        assert.ok([...fixture(variant)[1].tehais[0], "5p"].includes(result.reply.pai));
      } finally {
        await engine.close();
      }
    }
  });
}

test("三麻の存在しない座席と不明モデルを拒否する", async () => {
  await assert.rejects(createMahjongEngine({ variant: "three", seat: 3 }), RangeError);
  await assert.rejects(createMahjongEngine({ bits: 3 }), RangeError);
});
