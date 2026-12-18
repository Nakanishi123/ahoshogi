import assert from "node:assert/strict";
import test from "node:test";
import Majiang from "@kobalab/majiang-core";
import { EastGame } from "../demo/mahjong/cpu/game.js";
import { handTiles, meld, sameAction } from "../demo/mahjong/cpu/mjai.js";
import { beginner, rankedChoice, mikiriPlayer } from "../demo/mahjong/cpu/players.js";
import { fixedWall } from "./mahjong-fixture.js";

const seats = [0, 1, 2, 3];
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// CPU の入力経路を通し、席替え後や終局通知まで他家の牌がないことを確認する。
test("固定の山で東風戦を完走し、公開情報・収支・順位を照合", async () => {
  const rounds = [];
  const histories = seats.map(() => []);
  const game = new EastGame(fixedWall(1));
  const players = seats.map((id) => {
    const cpu = mikiriPlayer("strong", (events) => {
      histories[id].push(...events);
      return [{ mjai: { type: "hora", actor: 99 }, prob: 1 }];
    });
    return (state) => {
      const { events, view } = state;
      if (view) {
        assert.equal(view.hand, game.model.shoupai[game.model.player_id.indexOf(id)].toString());
        assert.equal(sum(view.scores) + 1000 * view.sticks, 100000);
        assert.ok(!("shan" in view || "shoupai" in view || "wall" in view));
      }
      for (const e of events) {
        assert.ok(!("log" in e || "shan" in e || "wall" in e));
        if (e.type === "start_kyoku") {
          if (id === 0) rounds.push(e.kyoku);
          assert.equal(e.oya, (e.kyoku - 1 + 2) % 4);
          assert.deepEqual(e.tehais[id], handTiles(view.hand));
          for (const other of seats.filter((i) => i !== id))
            assert.deepEqual(e.tehais[other], Array(13).fill("?"));
        } else if (e.type === "tsumo") {
          assert.equal(e.pai, id === e.actor ? handTiles(view.hand).at(-1) : "?");
        } else assert.ok(!("tehais" in e || "tehai" in e));
      }
      return cpu(state);
    };
  });
  const result = await game.play(players, 2);
  assert.deepEqual([...new Set(rounds)], [1, 2, 3, 4]);
  for (const [id, events] of histories.entries()) {
    assert.deepEqual(events[0], { type: "start_game", id });
    assert.deepEqual(events.at(-1), { type: "end_game" });
    assert.equal(events.filter((e) => e.type === "end_kyoku").length, rounds.length);
    assert.ok(events.some((e) => e.type === "reach_accepted"));
    assert.ok(events.some((e) => e.type === "hora"));
  }
  assert.equal(sum(result.scores), 100000);
  assert.deepEqual([...result.ranks].sort(), [1, 2, 3, 4]);
  const order = [2, 3, 0, 1].sort((a, b) => result.scores[b] - result.scores[a]);
  assert.deepEqual(
    result.ranks,
    seats.map((i) => order.indexOf(i) + 1),
  );
  assert.deepEqual(
    result,
    await new EastGame(fixedWall(1)).play(
      seats.map(() => beginner),
      2,
    ),
  );
});

test("存在しない打牌と合法手一覧の改ざんを拒否", async () => {
  const cheat = ({ legal }) => {
    if (!legal.length) return;
    legal[0].pai = "X";
    return legal[0];
  };
  await assert.rejects(
    new EastGame(fixedWall(2)).play([cheat, beginner, beginner, beginner], 0),
    /不正/,
  );
});

function deal(hand) {
  const game = new EastGame(fixedWall(42));
  game.kaiju(0);
  game.qipai();
  game.zimo();
  game.model.shoupai[0] = Majiang.Shoupai.fromString(hand);
  return game;
}

function respond(game, types) {
  for (const id of seats) {
    const choice = game.choices(id).find((m) => m.action.type === types[id]);
    if (types[id]) assert.ok(choice, types[id]);
    game.reply(id, choice?.reply);
  }
  game.next();
}

test("赤牌を含むチーの候補を区別し、同じ捨て牌にはポンを優先", () => {
  const game = deal("m123p123s123z1122m4");
  game.model.shoupai[1] = Majiang.Shoupai.fromString("m23056p123s123z11");
  game.model.shoupai[2] = Majiang.Shoupai.fromString("m44p12678s123z111");
  game.dapai("m4_");
  const legal = game.choices(1).map((m) => m.action);
  const red = { type: "chi", actor: 1, target: 0, pai: "4m", consumed: ["5mr", "3m"] };
  const candidates = [
    { mjai: { ...red, consumed: ["2m", "6m"] }, prob: 0.9 },
    { mjai: red, prob: 0.1 },
  ];
  assert.deepEqual(rankedChoice(legal, candidates, "strong").consumed, ["3m", "5mr"]);
  for (const change of [
    { target: 2 },
    { actor: 2 },
    { pai: "4s" },
    { consumed: ["5m", "3m"] },
    { consumed: ["5mr"] },
  ]) {
    assert.equal(sameAction(red, { ...red, ...change }), false);
  }
  respond(game, [null, "chi", "pon"]);
  assert.equal(game.model.lunban, 2);
  assert.deepEqual(game.model.shoupai[2]._fulou, ["m444="]);
  assert.ok(game.choices(2).every((m) => m.action.type === "dahai"));
});

test("赤五を使うポン・各種カンとツモ切りを区別", () => {
  assert.deepEqual(meld("s505+", 2), {
    type: "pon",
    actor: 2,
    target: 3,
    pai: "5s",
    consumed: ["5s", "5sr"],
  });
  assert.deepEqual(meld("p555+0", 1), {
    type: "kakan",
    actor: 1,
    pai: "5pr",
    consumed: ["5p", "5p", "5p"],
  });
  assert.deepEqual(meld("m5550", 3), {
    type: "ankan",
    actor: 3,
    consumed: ["5m", "5m", "5m", "5mr"],
  });
  assert.deepEqual(meld("s5505-", 0), {
    type: "daiminkan",
    actor: 0,
    target: 3,
    pai: "5s",
    consumed: ["5s", "5s", "5sr"],
  });
  const game = deal("m123p123s123z1122z1");
  const moves = game
    .choices(0)
    .map((m) => m.action)
    .filter((a) => a.type === "dahai" && a.pai === "E");
  assert.equal(moves.length, 2);
  assert.ok(!sameAction(...moves));
});

test("リーチを宣言し、ロンがなければ供託して暗槓以外はツモ切り", () => {
  const game = deal("m123p123s123z1112m9");
  const reach = game.choices(0).find((m) => m.action.type === "reach_dahai" && m.action.tsumogiri);
  assert.equal(reach.reply.dapai, "m9_*");
  game.reply(0, reach.reply);
  for (const id of [1, 2, 3]) game.reply(id, {});
  game.next();
  assert.deepEqual(game.events(1).slice(-2), [
    { type: "reach", actor: 0 },
    { type: "dahai", actor: 0, pai: "9m", tsumogiri: true },
  ]);
  assert.equal(game.model.defen[0], 25000);
  respond(game, []);
  assert.equal(game.model.defen[0], 24000);
  assert.equal(game.model.lizhibang, 1);
  for (let i = 0; i < 3; i++) {
    respond(game, { [i + 1]: "dahai" });
    respond(game, []);
  }
  assert.deepEqual(
    game
      .choices(0)
      .filter((m) => m.action.type === "dahai")
      .map((m) => m.action.tsumogiri),
    [true],
  );
});

test("ロンはポンより優先し、フリテンの席には提示しない", () => {
  for (const furiten of [false, true]) {
    const game = deal("m123p123s123z1122z5");
    game.model.shoupai[1] = Majiang.Shoupai.fromString("m123p123s123z1115");
    game.model.shoupai[2] = Majiang.Shoupai.fromString("m123p123s123z2255");
    game._neng_rong[1] = !furiten;
    game.dapai("z5_");
    assert.equal(
      game.choices(1).some((m) => m.action.type === "hora"),
      !furiten,
    );
    if (!furiten) {
      respond(game, [null, "hora", "pon"]);
      const e = game.events(0).at(-2);
      assert.equal(e.actor, 1);
      assert.equal(e.target, 0);
      assert.ok(e.deltas[1] > 0 && e.deltas[0] === -e.deltas[1]);
    }
  }
});

test("ツモ和了、九種九牌、山の残り0枚での流局", () => {
  const win = deal("m123p123s123z1112z2");
  respond(win, ["hora"]);
  assert.equal(win.events(1).at(-2).type, "hora");
  const abort = deal("m19p19s19z1234567z1");
  respond(abort, ["ryukyoku"]);
  assert.equal(abort.view(0).summary, "九種九牌");
  const draw = deal("m123p123s123z1112m9");
  draw.model.shan._pai.length = 14;
  for (const river of draw.model.he) river.dapai("s4");
  draw.dapai("m9_");
  respond(draw, []);
  const e = draw.events(3).at(-2);
  assert.equal(e.type, "ryukyoku");
  assert.equal(sum(e.deltas), 0);
  assert.equal(e.deltas[0], 3000);
});

test("ふつうは近い候補でのみ揺らぎ、和了と明確な一位を守る", () => {
  const legal = deal("m123p123s123z1112m9")
    .choices(0)
    .map((m) => m.action)
    .filter((a) => a.type === "dahai");
  const top = legal.slice(0, 2).map((mjai, i) => ({ mjai, prob: i ? 0.4 : 0.6 }));
  assert.equal(
    rankedChoice(legal, top, "normal", () => 0.99),
    legal[1],
  );
  assert.equal(
    rankedChoice(legal, top, "strong", () => 0.99),
    legal[0],
  );
  const close = [0.36, 0.28, 0.18, 0.1, 0.08].map((prob, i) => ({ prob, mjai: legal[i] }));
  assert.equal(
    rankedChoice(legal, close, "normal", () => 0.99),
    legal[3],
  );
  const distant = [0.74, 0.21, 0.05].map((prob, i) => ({ prob, mjai: legal[i] }));
  assert.equal(
    rankedChoice(legal, distant, "normal", () => 0.99),
    legal[1],
  );
  top[0].prob = 0.9;
  top[1].prob = 0.1;
  assert.equal(
    rankedChoice(legal, top, "normal", () => 0.99),
    legal[0],
  );
  const win = { type: "hora", actor: 0, target: 0, pai: "9m" };
  assert.equal(rankedChoice([...legal, win], top, "normal"), win);
});

test("四麻Q4の1モデルで3席を交互に進め、各席の手牌に合う打牌を取得", async () => {
  const { readFileSync } = await import("node:fs");
  const { createSessions } = await import("../demo/mahjong/cpu/sessions.js");
  const sessions = await createSessions(
    readFileSync("dist/mahjong/models/four-q4.mikiriq"),
    [1, 2, 3],
  );
  try {
    const game = new EastGame(fixedWall(12));
    game.kaiju(1);
    game.qipai();
    for (const id of [1, 2, 3]) sessions.feed(id, game.events(id));
    game.zimo();
    for (const id of [1, 2, 3]) {
      const legal = game.choices(id).map((m) => m.action);
      const ranked = sessions.feed(id, game.events(id));
      assert.equal(ranked[0].mjai.actor, id);
      const top = rankedChoice(legal, ranked, "strong");
      assert.deepEqual(top, ranked[0].mjai);
      const move = game.choices(id).find((m) => sameAction(m.action, top));
      assert.ok(move.reply.dapai);
      game.dapai(move.reply.dapai);
      respond(game, []);
    }
  } finally {
    sessions.close();
  }
});

test("赤五だけを持って通常の五を引いた場合、通常の五はツモ切りに限る", () => {
  const game = deal("m07p409s4z3345m5,s888=");
  const legal = game
    .choices(0)
    .map((m) => m.action)
    .filter((a) => a.type === "dahai");
  assert.deepEqual(
    legal.filter((a) => a.pai.startsWith("5m")).map((a) => [a.pai, a.tsumogiri]),
    [
      ["5mr", false],
      ["5m", true],
    ],
  );
  const invalid = { type: "dahai", actor: 0, pai: "5m", tsumogiri: false };
  assert.equal(rankedChoice(legal, [{ mjai: invalid, prob: 1 }], "strong"), undefined);
});

test("自分の河に待ち牌があればロンできない。見逃した同巡も同様", () => {
  for (const ownDiscard of [false, true]) {
    const game = deal(ownDiscard ? "m123p123s123z1115z5" : "m123p123s123z1115z3");
    game.dapai(ownDiscard ? "z5_" : "z3_");
    respond(game, []);
    game.model.shoupai[1] = Majiang.Shoupai.fromString("m123456p123s123z25");
    game.dapai("z5_");
    assert.equal(
      game.choices(0).some((m) => m.action.type === "hora"),
      !ownDiscard,
    );
    respond(game, []);
    game.model.shoupai[2] = Majiang.Shoupai.fromString("p123456s123m345z25");
    game.dapai("z5_");
    assert.ok(!game.choices(0).some((m) => m.action.type === "hora"));
  }
});
