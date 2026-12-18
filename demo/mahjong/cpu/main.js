import { EastGame } from "./game.js";
import { beginner, mikiriPlayer } from "./players.js";
import { handTiles, tile, meld } from "./mjai.js";
import { face } from "./tiles.js";
import { actionLabel, tileLabel } from "../action-label.js";

const $ = (id) => document.getElementById(id);
const names = ["あなた", "CPU 1", "CPU 2", "CPU 3"];
const levels = { beginner: "入門", normal: "ふつう", strong: "強い" };
let lastDiscard;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const format = (n) => n.toLocaleString("ja-JP");
$("illustration").append(...["5pr", "E", "3s"].map(face));
$("leave").onclick = () => {
  if (confirm("この対局を終了しますか？")) location.reload();
};
$("result").oncancel = (e) => e.preventDefault();

function showTable(view, event) {
  const { round, honba, remaining, sticks, dora, turn, rivers, melds, scores, dealer } = view;
  if (event.type === "start_kyoku" || event.consumed) lastDiscard = undefined;
  if (event.type === "dahai") lastDiscard = event.actor;
  $("center").innerHTML =
    `<b>東${round}局</b> ${honba}本場　供託 ${sticks}<strong>残り ${remaining} 枚</strong><div>ドラ表示 </div>`;
  $("center").lastChild.append(...dora.map(face));
  for (let id = 0; id < 4; id++) {
    const seat = $("seat" + id);
    const wind = "東南西北"[(id - dealer + 4) % 4];
    const reach = rivers[id].some((p) => p.includes("*"));
    seat.classList.toggle("turn", id === turn);
    seat.innerHTML = `<div class="name"><b>${wind}</b> ${names[id]} ${reach ? "<em>立直</em>" : ""}<strong>${format(scores[id])}</strong></div><div class="river"></div><div class="melds"></div>`;
    for (const [index, p] of rivers[id].entries()) {
      if (/[+=-]$/.test(p)) continue;
      const piece = face(tile(p));
      if (p.includes("*")) piece.classList.add("reach");
      if (id === lastDiscard && index === rivers[id].length - 1) piece.classList.add("last");
      seat.querySelector(".river").append(piece);
    }
    for (const m of melds[id]) {
      const group = document.createElement("span");
      const call = meld(m, id);
      const marker = m.search(/[+=-]/) - 2;
      group.title = actionLabel({ mjai: call });
      for (const [i, p] of handTiles(m.replace(/[+=-]/, "")).entries()) {
        const piece = face(p);
        if (i === marker) piece.classList.add("called");
        group.append(piece);
      }
      seat.querySelector(".melds").append(group);
    }
  }
}

function hand(view, actions = [], choose) {
  const tiles = handTiles(view.hand);
  $("hand").replaceChildren();
  tiles.forEach((p, i) => {
    const drawn = view.drawn && i === tiles.length - 1;
    const move = actions.find((a) => a.pai === p && a.tsumogiri === drawn);
    const button = document.createElement("button");
    button.disabled = !move;
    button.className = drawn ? "drawn" : "";
    button.setAttribute("aria-label", tileLabel(p) + (drawn ? " ツモ切り" : " 手出し"));
    button.append(face(p));
    if (move) button.onclick = () => choose(move);
    $("hand").append(button);
  });
}

function promptMove(view, legal) {
  return new Promise((resolve) => {
    function choose(move) {
      $("moves").replaceChildren();
      hand(view);
      resolve(move);
    }
    function option(text, fn, primary = false) {
      const b = document.createElement("button");
      b.textContent = text;
      if (primary) b.className = "accent";
      b.onclick = fn;
      $("moves").append(b);
    }
    function render(reach = false) {
      $("moves").replaceChildren();
      const discards = legal.filter((a) => a.type === (reach ? "reach_dahai" : "dahai"));
      hand(view, discards, choose);
      $("status").textContent = reach
        ? "リーチする打牌を選んでください"
        : discards.length
          ? "あなたの番です。切る牌を選んでください。"
          : "鳴き・和了を選べます";
      if (reach) return option("取り消す", () => render());
      if (legal.some((a) => a.type === "reach_dahai")) option("リーチ", () => render(true), true);
      for (const a of legal) {
        if (a.type === "dahai" || a.type === "reach_dahai") continue;
        const label =
          a.type === "hora"
            ? (a.target === a.actor ? "ツモ" : "ロン") + "・" + tileLabel(a.pai)
            : a.type === "ryukyoku"
              ? "九種九牌"
              : actionLabel({ mjai: a });
        option(label, () => choose(a), a.type === "hora");
      }
    }
    render();
  });
}

function results(title, detail, scores, deltas, ranks) {
  $("result-title").textContent = title;
  $("detail").textContent = detail;
  $("scores").replaceChildren();
  const order = [0, 1, 2, 3];
  if (ranks) order.sort((a, b) => ranks[a] - ranks[b]);
  for (const i of order) {
    const li = document.createElement("li");
    li.innerHTML = `<b>${ranks ? ranks[i] + "位　" : ""}${names[i]}</b> <span>${deltas ? (deltas[i] > 0 ? "+" : "") + format(deltas[i]) : ""}</span> <strong>${format(scores[i])} 点</strong>`;
    $("scores").append(li);
  }
  $("continue").textContent = ranks ? "再対局" : "次へ";
  $("result").showModal();
  return new Promise(
    (resolve) =>
      ($("continue").onclick = () => {
        $("result").close();
        resolve();
      }),
  );
}

async function human({ view, events, legal }) {
  if (!view) return;
  const event = events.find((e) => e.type === "hora" || e.type === "ryukyoku") ?? events.at(-1);
  showTable(view, event);
  hand(view);
  if (event.deltas) {
    const { actor, target, deltas } = event;
    const title =
      event.type === "hora" ? names[actor] + "の" + (actor === target ? "ツモ" : "ロン") : "流局";
    await results(
      title,
      `東${view.round}局　${view.honba}本場　${view.summary}`,
      view.scores.map((s, i) => s + deltas[i]),
      deltas,
    );
    return;
  }
  if (legal.length) {
    if (legal.length === 1 && view.hand.includes("*") && legal[0].type === "dahai") return legal[0];
    return promptMove(view, legal);
  }
  const reach = events.some((e) => e.type === "reach");
  const description =
    event.type === "dahai"
      ? (reach ? "リーチ・" : "") + tileLabel(event.pai) + "を打牌"
      : event.type === "tsumo"
        ? "ツモ"
        : actionLabel({ mjai: event });
  $("status").textContent =
    event.actor === undefined ? "配牌" : names[event.actor] + "　" + description;
  if (event.type === "dahai" || event.consumed) await wait(260);
}

$("setup").onsubmit = async (e) => {
  e.preventDefault();
  const level = new FormData(e.target).get("level");
  $("error").textContent = "";
  $("setup").querySelector("fieldset").disabled = true;
  $("start").disabled = true;
  let table;
  try {
    if (level !== "beginner") {
      $("loading").textContent = "AIを準備しています…";
      const { openTable } = await import("./client.js");
      table = await openTable();
    }
    $("level").textContent = "東風戦　／　" + levels[level];
    $("lobby").hidden = true;
    $("game").hidden = false;
    const cpus = [1, 2, 3].map((id) =>
      table ? mikiriPlayer(level, (events) => table.feed(id, events)) : beginner,
    );
    const { scores, ranks } = await new EastGame().play([human, ...cpus]);
    await results("最終順位", "東風戦　／　" + levels[level], scores, null, ranks);
  } catch (error) {
    $("error").textContent = "対局を続けられません。" + error.message;
  } finally {
    table?.close();
    $("loading").textContent = "";
    $("game").hidden = true;
    $("lobby").hidden = false;
    $("setup").querySelector("fieldset").disabled = false;
    $("start").disabled = false;
  }
};
