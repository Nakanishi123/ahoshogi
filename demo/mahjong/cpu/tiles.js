import { tileLabel } from "../action-label.js";

// 筒子と索子は小さな河でも見分けられるように数字を添える。
const patterns = [
  "",
  "5",
  "28",
  "159",
  "1379",
  "13579",
  "134679",
  "1234679",
  "12346789",
  "123456789",
];
export function face(p) {
  const el = document.createElement("span");
  el.className = "tile";
  el.title = tileLabel(p);
  el.setAttribute("aria-label", el.title);
  const [n, s, red] = p;
  if (!s) {
    el.classList.add("honor", n);
    const glyph = document.createElement("b");
    glyph.textContent = el.title;
    el.append(glyph);
  } else if (s === "m") {
    el.innerHTML = "<b>" + "〇一二三四五六七八九"[n] + "</b><i>萬</i>";
  } else {
    el.classList.add(s);
    el.dataset.number = n;
    const grid = document.createElement("span");
    grid.className = "pips";
    for (const pos of patterns[n]) {
      const pip = document.createElement("i");
      pip.style.gridArea = Math.ceil(pos / 3) + " / " + (((pos - 1) % 3) + 1);
      grid.append(pip);
    }
    el.append(grid);
  }
  if (red) el.classList.add("red");
  return el;
}
