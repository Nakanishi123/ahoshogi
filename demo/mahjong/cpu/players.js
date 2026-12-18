import Majiang from "@kobalab/majiang-core";
import { sameAction, handTiles, tile } from "./mjai.js";

// 門前でシャンテン数を下げ、同じなら見えていない有効牌の多い方を選ぶ。
export function beginner({ legal, view }) {
  const forced = legal.find((a) => a.type === "hora") ?? legal.find((a) => a.type === "none");
  if (forced || !legal.length) return forced;
  const hand = Majiang.Shoupai.fromString(view.hand);
  const candidates = hand.get_dapai().flatMap((p) => {
    const options = legal.filter((a) => a.pai === tile(p) && a.tsumogiri === p.endsWith("_"));
    if (!options.length) return [];
    const action = options.find((a) => a.type === "reach_dahai") ?? options[0];
    const after = hand.clone().dapai(p);
    return { action, after, shanten: Majiang.Util.xiangting(after) };
  });
  const best = Math.min(...candidates.map((c) => c.shanten));
  const visible = [
    ...handTiles(view.hand),
    ...view.dora,
    ...view.rivers
      .flat()
      .filter((p) => !/[+=-]$/.test(p))
      .map(tile),
    ...view.melds.flat().flatMap((m) => handTiles(m.replace(/[+=-]/, ""))),
  ].map((p) => p.replace("r", ""));
  let score = -Infinity;
  let move;
  for (const { action, after, shanten } of candidates) {
    if (shanten !== best) continue;
    const count = Majiang.Util.tingpai(after).reduce(
      (n, t) => n + 4 - visible.filter((v) => v === tile(t)).length,
      0,
    );
    if (count <= score) continue;
    score = count;
    move = action;
  }
  return move;
}

export function rankedChoice(legal, candidates, level, random = Math.random) {
  const ranked = [];
  for (const { mjai, prob } of candidates) {
    const action = legal.find((a) => sameAction(a, mjai));
    if (action) ranked.push({ action, prob });
  }
  const first = ranked[0];
  if (!first || level === "strong") return first?.action;
  const win = legal.find((a) => a.type === "hora");
  if (win) return win;
  if (first.prob >= 0.8) return first.action;
  const close = ranked.slice(0, 4).filter((c) => c.prob >= first.prob * 0.08);
  return close[Math.floor(random() * close.length)]?.action ?? first.action;
}

// 判断が必要になるまで同じ席のイベントをまとめて WASM に送る。
export function mikiriPlayer(level, feed, random) {
  const queue = [];
  return async (state) => {
    queue.push(...state.events);
    const end = state.events.some((e) => e.type === "end_game");
    if (!state.legal.length && !end) return;
    const candidates = await feed(queue.splice(0));
    if (!end) return rankedChoice(state.legal, candidates, level, random) ?? beginner(state);
  };
}
