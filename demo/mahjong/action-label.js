const moves = {
  dahai: "打牌",
  reach: "リーチ",
  reach_dahai: "リーチ",
  chi: "チー",
  pon: "ポン",
  ankan: "暗槓",
  kakan: "加槓",
  daiminkan: "大明槓",
  hora: "和了",
  nukidora: "抜きドラ",
  ryukyoku: "流局",
  none: "見送り",
};
const honors = { E: "東", S: "南", W: "西", N: "北", P: "白", F: "發", C: "中" };
const suits = { m: "萬", p: "筒", s: "索" };

export function tileLabel(tile) {
  if (Object.hasOwn(honors, tile)) return honors[tile];
  const match = /^([1-9])([mps])(r?)$/.exec(tile);
  if (!match) return tile;
  return `${match[3] ? "赤" : ""}${match[1]}${suits[match[2]]}`;
}

export function actionLabel(candidate) {
  const action = candidate.mjai;
  if (!action || typeof action.type !== "string") return candidate.label;
  const name = Object.hasOwn(moves, action.type) ? moves[action.type] : action.type;
  const consumed = Array.isArray(action.consumed)
    ? action.consumed.filter((tile) => typeof tile === "string")
    : [];
  const tile =
    typeof action.pai === "string" ? action.pai : action.type === "ankan" ? consumed[0] : undefined;
  const base = tile ? `${name}：${tileLabel(tile)}` : name;
  if (action.type === "ankan" || consumed.length === 0) return base;
  return `${base}（${consumed.map(tileLabel).join("・")}）`;
}
