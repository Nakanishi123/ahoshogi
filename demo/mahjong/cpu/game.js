import Majiang from "@kobalab/majiang-core";
import { tile, handTiles, meld, discard, sameAction } from "./mjai.js";

const seats = [0, 1, 2, 3];
const rule = Majiang.rule({ 場数: 1, 延長戦方式: 0 });

// Game の同期モードで一手ずつ進め、全席の応答を待ってから Game.next に渡す。
// Game の局内番号 l は親が0。MJAI の actor は対局中変わらない player_id。
export class EastGame extends Majiang.Game {
  constructor(wall) {
    const messages = seats.map(() => []);
    super(
      messages.map((inbox) => ({ action: (msg) => inbox.push(msg) })),
      null,
      rule,
      "東風戦",
    );
    this._sync = true;
    this.messages = messages;
    this.wall = wall;
  }

  qipai() {
    super.qipai(this.wall?.(rule));
  }

  choices(id) {
    const { player_id, lunban, shoupai } = this.model;
    const l = player_id.indexOf(id);
    const target = player_id[lunban];
    const moves = [];
    const add = (action, reply) => moves.push({ action, reply });
    const win = (p) => add({ type: "hora", actor: id, target, pai: tile(p) }, { hule: true });
    const draw = ["zimo", "gangzimo"].includes(this._status);
    if (id === target && (draw || (this._status === "fulou" && !this._gang))) {
      if (draw) {
        if (this.allow_hule()) win(shoupai[l]._zimo);
        if (this.allow_pingju())
          add({ type: "ryukyoku", actor: id, reason: "kyuushu" }, { daopai: true });
        for (const gang of this.get_gang_mianzi()) add(meld(gang, id), { gang });
      }
      const reach = draw && this.allow_lizhi();
      // core 1.4.1 は赤5を持って通常5を引くと、通常5が手中に
      // なくても手出しを返す場合がある。ツモ牌を除いた現物を確認する。
      const held = handTiles(shoupai[l].toString());
      if (draw) held.pop();
      for (const p of this.get_dapai()) {
        if (!p.endsWith("_") && !held.includes(tile(p))) continue;
        add(discard(p, id), { dapai: p });
        if (reach && reach.includes(p)) add(discard(p + "*", id), { dapai: p + "*" });
      }
    } else if (id !== target && this._status === "dapai") {
      if (this.allow_hule(l)) win(this._dapai);
      for (const fulou of [
        ...this.get_peng_mianzi(l),
        ...this.get_gang_mianzi(l),
        ...this.get_chi_mianzi(l),
      ]) {
        add(meld(fulou, id), { fulou });
      }
      if (moves.length) add({ type: "none" }, {});
    } else if (
      id !== target &&
      this._status === "gang" &&
      /[+=-]\d$/.test(this._gang) &&
      this.allow_hule(l)
    ) {
      win(this._gang[0] + this._gang.at(-1));
      add({ type: "none" }, {});
    }
    return moves;
  }

  // 配牌・ツモは Game が各席用に伏せた通知からのみ取り出す。
  // 終局時の jieju には全牌譜があるので、丸ごと転送しない。
  events(id) {
    const { player_id: ids, defen } = this.model;
    const events = [];
    for (const msg of this.messages[id].splice(0)) {
      const [kind, data] = Object.entries(msg)[0];
      const actor = ids[data.l];
      if (kind === "kaiju") events.push({ type: "start_game", id });
      if (kind === "qipai")
        events.push({
          type: "start_kyoku",
          bakaze: "E",
          kyoku: data.jushu + 1,
          oya: ids[0],
          honba: data.changbang,
          kyotaku: data.lizhibang,
          dora_marker: tile(data.baopai),
          scores: [...defen],
          tehais: seats.map((i) =>
            i === id ? handTiles(data.shoupai[ids.indexOf(id)]) : Array(13).fill("?"),
          ),
        });
      if (kind === "kaigang") events.push({ type: "dora", dora_marker: tile(data.baopai) });
      if (kind === "zimo" || kind === "gangzimo")
        events.push({ type: "tsumo", actor, pai: tile(data.p) });
      if (kind === "dapai") {
        if (data.p.endsWith("*")) events.push({ type: "reach", actor });
        events.push({ ...discard(data.p, actor), type: "dahai" });
      }
      if (kind === "gang" || kind === "fulou") events.push(meld(data.m, actor));
      if (kind === "hule" || kind === "pingju") {
        const deltas = seats.map((i) => data.fenpei[ids.indexOf(i)]);
        events.push(
          kind === "hule"
            ? { type: "hora", actor, target: ids[data.baojia] ?? actor, deltas }
            : { type: "ryukyoku", deltas },
        );
        if (!this._hule.length) events.push({ type: "end_kyoku" });
      }
      if (kind === "jieju") events.push({ type: "end_game" });
    }
    return events;
  }

  view(id) {
    const {
      player_id: ids,
      shoupai,
      he,
      shan,
      jushu,
      changbang,
      lizhibang,
      defen,
      lunban,
    } = this.model;
    if (this._status === "kaiju" || this._status === "jieju") return null;
    const l = ids.indexOf(id);
    const result = this._paipu.log.at(-1).at(-1);
    const win = result.hule;
    const value = win?.damanguan
      ? "役満"
      : win
        ? [win.fu && win.fu + "符", win.fanshu + "翻"].filter(Boolean).join(" ")
        : "";
    const summary = win
      ? win.hupai.map((y) => y.name).join("・") + "　" + value + "　" + win.defen + "点"
      : result.pingju?.name;
    return {
      summary,
      id,
      dealer: ids[0],
      turn: ids[lunban],
      round: jushu + 1,
      honba: changbang,
      sticks: lizhibang,
      scores: [...defen],
      remaining: shan.paishu,
      dora: shan.baopai.map(tile),
      hand: shoupai[l].toString(),
      drawn: shoupai[l]._zimo?.length === 2,
      rivers: seats.map((i) => [...he[ids.indexOf(i)]._pai]),
      melds: seats.map((i) => [...shoupai[ids.indexOf(i)]._fulou]),
    };
  }

  async play(players, dealer) {
    this.kaiju(dealer);
    let acceptedReach;
    for (;;) {
      for (const id of seats) {
        const events = this.events(id);
        if (acceptedReach !== undefined)
          events.unshift({ type: "reach_accepted", actor: acceptedReach });
        const moves = this.choices(id);
        const legal = moves.map(({ action }) => structuredClone(action));
        const selected = await players[id]({ events, legal, view: this.view(id) });
        const choice = moves.find((m) => sameAction(m.action, selected));
        if ((moves.length && !choice) || (!moves.length && selected != null))
          throw new Error("不正な着手です");
        this.reply(id, choice?.reply);
      }
      if (this._status === "jieju")
        return { scores: [...this._paipu.defen], ranks: [...this._paipu.rank] };
      // 宣言牌のロンなど、供託されなかったリーチには成立通知を出さない。
      const sticks = this.model.lizhibang;
      const actor = this.model.player_id[this.model.lunban];
      this.next();
      acceptedReach = this.model.lizhibang > sticks ? actor : undefined;
    }
  }
}
