import { createMahjongEngine } from "ahoshogi/mahjong";
import { actionLabel } from "./action-label.js";

const byId = (id) => document.getElementById(`mahjong-${id}`);
const form = byId("form");
const settings = byId("settings");
const variant = byId("model");
const bits = byId("bits");
const seat = byId("seat");
const editor = byId("events");
const status = byId("status");
const candidates = byId("candidates");
const detail = byId("detail");
const result = byId("result");
const formatProb = new Intl.NumberFormat("ja-JP", { style: "percent", maximumFractionDigits: 1 });
let sampleText = "";

function loadSample() {
  const three = variant.value === "three";
  const playerCount = three ? 3 : 4;
  const player = Number(seat.value);
  const knownTiles = three
    ? ["E", "E", "P", "3s", "7p", "9m", "6p", "C", "7p", "F", "6p", "4s", "C"]
    : ["9m", "3m", "9m", "E", "9p", "8p", "2m", "6p", "S", "2p", "6m", "4p", "W"];
  const events = [
    { type: "start_game" },
    {
      type: "start_kyoku",
      bakaze: "E",
      dora_marker: three ? "4s" : "7s",
      kyoku: player + 1,
      honba: 0,
      kyotaku: 0,
      oya: player,
      scores: Array(playerCount).fill(three ? 35000 : 25000),
      tehais: Array.from({ length: playerCount }, (_, i) =>
        i === player ? knownTiles : Array(13).fill("?"),
      ),
    },
    { type: "tsumo", actor: player, pai: three ? "1s" : "6s" },
  ];
  sampleText = events.map((event) => JSON.stringify(event)).join("\n");
  editor.value = sampleText;
}

function parseEvents(text) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("MJAIイベントを入力してください。");
  const events = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line));
  if (!events.length || !events.every((event) => event && typeof event.type === "string")) {
    throw new Error("各イベントに type が必要です。");
  }
  return events;
}

function resetOutput(message, phase) {
  status.textContent = message;
  status.dataset.phase = phase;
  candidates.replaceChildren();
  candidates.hidden = true;
  detail.hidden = true;
  detail.open = false;
  result.textContent = "";
}

function settingsChanged() {
  seat.options[3].disabled = variant.value === "three";
  if (seat.options[3].disabled && seat.value === "3") seat.value = "0";
  if (editor.value === sampleText) loadSample();
  resetOutput("着手を調べると結果が表示されます。", "idle");
}

byId("sample").addEventListener("click", () => {
  loadSample();
  resetOutput("サンプルを読み込みました。", "idle");
});
for (const element of [variant, bits, seat]) element.addEventListener("change", settingsChanged);
editor.addEventListener("input", () => resetOutput("着手を調べると結果が表示されます。", "idle"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (settings.disabled) return;
  settings.disabled = true;
  resetOutput("モデルを読み込み、局面を解析しています…", "loading");
  let engine;
  try {
    const events = parseEvents(editor.value);
    engine = await createMahjongEngine({
      variant: variant.value,
      bits: Number(bits.value),
      seat: Number(seat.value),
      backend: "wasm",
      topK: 5,
      modelBaseUrl: new URL("../models/mahjong/v2612/", location.href),
    });
    const analysis = await engine.feed(events, { withOutcome: true });
    status.dataset.phase = "done";
    status.textContent = analysis.top_k.length
      ? "AIが選んだ候補を、選択確率の高い順に表示しています。"
      : "最後のイベントには着手候補がありません。ツモや相手の打牌までのログでお試しください。";
    for (const entry of analysis.top_k) {
      const item = document.createElement("li");
      item.textContent = `${actionLabel(entry)} ${formatProb.format(entry.prob)}`;
      candidates.append(item);
    }
    candidates.hidden = !analysis.top_k.length;
    result.textContent = JSON.stringify(analysis, null, 2);
    detail.hidden = false;
  } catch (error) {
    resetOutput(
      `解析できませんでした。\n${error instanceof Error ? error.message : String(error)}`,
      "error",
    );
  } finally {
    try {
      await engine?.close();
    } catch {
      // Closing does not change the displayed analysis.
    } finally {
      settings.disabled = false;
    }
  }
});

loadSample();
