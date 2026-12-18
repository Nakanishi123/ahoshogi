import {
  createReversiEngine,
  initialReversiPosition,
  playReversi,
  reversiLegalMoves,
} from "ahoshogi/reversi";

const board = document.querySelector("#board");
const status = document.querySelector("#status");
const blackScore = document.querySelector("#black-score");
const whiteScore = document.querySelector("#white-score");
const reset = document.querySelector("#reset");
const pass = document.querySelector("#pass");

let position = initialReversiPosition();
let phase = "loading";
let generation = 0;
let engine;
let initialization;
let searchQueue = Promise.resolve();
let last = null;
let focusSquare = reversiLegalMoves(position)[0];
const squares = [];

function coordinate(index) {
  return String.fromCharCode(97 + (index % 8)) + (Math.floor(index / 8) + 1);
}

for (let row = 0; row < 8; row++) {
  const line = document.createElement("div");
  line.className = "row";
  line.setAttribute("role", "row");
  for (let col = 0; col < 8; col++) {
    const index = row * 8 + col;
    const cell = document.createElement("div");
    cell.setAttribute("role", "gridcell");
    const square = document.createElement("button");
    square.type = "button";
    square.className = "cell";
    square.dataset.move = index;
    const disc = document.createElement("span");
    disc.className = "disc";
    disc.setAttribute("aria-hidden", "true");
    square.append(disc);
    square.addEventListener("click", () => {
      if (phase !== "human" || square.dataset.legal !== "true") return;
      position = playReversi(position, index);
      last = index;
      advance();
    });
    square.addEventListener("focus", () => setFocus(index));
    squares.push(square);
    cell.append(square);
    line.append(cell);
  }
  board.append(line);
}

function setFocus(index) {
  squares[focusSquare].tabIndex = -1;
  focusSquare = index;
  squares[index].tabIndex = 0;
}

board.addEventListener("keydown", (event) => {
  const row = Math.floor(focusSquare / 8);
  const col = focusSquare % 8;
  let next;
  switch (event.key) {
    case "ArrowLeft":
      next = row * 8 + Math.max(0, col - 1);
      break;
    case "ArrowRight":
      next = row * 8 + Math.min(7, col + 1);
      break;
    case "ArrowUp":
      next = Math.max(0, row - 1) * 8 + col;
      break;
    case "ArrowDown":
      next = Math.min(7, row + 1) * 8 + col;
      break;
    case "Home":
      next = event.ctrlKey ? 0 : row * 8;
      break;
    case "End":
      next = event.ctrlKey ? 63 : row * 8 + 7;
      break;
    default:
      return;
  }
  event.preventDefault();
  squares[next].focus();
});

function stoneCount(bits) {
  let count = 0;
  while (bits) {
    bits &= bits - 1n;
    count++;
  }
  return count;
}

function render(next, message, moves = []) {
  phase = next;
  status.dataset.phase = next;
  if (status.textContent !== message) status.textContent = message;
  reset.textContent = next === "error" ? "再試行" : "最初から";
  pass.hidden = next !== "pass";
  blackScore.textContent = stoneCount(position.black);
  whiteScore.textContent = stoneCount(position.white);
  const legal = new Set(moves);
  for (const [index, button] of squares.entries()) {
    const bit = 1n << BigInt(index);
    const stone = position.black & bit ? "black" : position.white & bit ? "white" : "empty";
    const available = legal.has(index);
    button.dataset.stone = stone;
    button.dataset.legal = available;
    button.dataset.last = index === last;
    button.tabIndex = index === focusSquare ? 0 : -1;
    button.setAttribute("aria-disabled", String(!available));
    const content = stone === "black" ? "黒" : stone === "white" ? "白" : "空き";
    button.setAttribute(
      "aria-label",
      coordinate(index) +
        "、" +
        (available ? "置けます" : content) +
        (index === last ? "、直前の手" : ""),
    );
  }
}

function advance(note = "") {
  const moves = reversiLegalMoves(position);
  if (!moves.length) {
    const other = position.turn === "black" ? "white" : "black";
    if (!reversiLegalMoves({ ...position, turn: other }).length) {
      const diff = stoneCount(position.black) - stoneCount(position.white);
      const result =
        diff > 0 ? "あなたの勝ちです。" : diff < 0 ? "AIの勝ちです。" : "引き分けです。";
      render("ended", "対局終了。" + result);
    } else if (position.turn === "black") {
      render("pass", note + "置ける場所がありません。パスしてください。");
    } else {
      position = playReversi(position, null);
      advance("AIはパス。");
    }
    return;
  }
  if (position.turn === "black") {
    render("human", note + "あなたの番です。", moves);
    return;
  }

  const token = generation;
  const snapshot = position;
  render("thinking", note + "AIが考えています…");
  // Serialize calls on the same worker. A reset invalidates an outstanding reply.
  searchQueue = searchQueue.then(async () => {
    if (token !== generation) return;
    try {
      const { move } = await engine.search({ position: snapshot, depth: 6, timeMs: 180 });
      if (token !== generation) return;
      if (move === null) throw Error("Unexpected Reversi pass");
      position = playReversi(snapshot, move);
      last = move;
      advance();
    } catch (error) {
      if (token === generation) showError(error);
    }
  });
}

function showError(error) {
  console.error("Reversi demo:", error);
  engine?.dispose();
  engine = undefined;
  render("error", "AIを動かせませんでした。もう一度お試しください。");
}

async function restart() {
  const token = ++generation;
  position = initialReversiPosition();
  last = null;
  if (!board.contains(document.activeElement)) setFocus(reversiLegalMoves(position)[0]);
  if (!engine) {
    render("loading", "AIを準備しています…");
    initialization ??= createReversiEngine().finally(() => {
      initialization = undefined;
    });
    try {
      const loaded = await initialization;
      if (token !== generation) return;
      engine = loaded;
    } catch (error) {
      if (token === generation) showError(error);
      return;
    }
  }
  if (token === generation) advance();
}

pass.addEventListener("click", () => {
  if (phase !== "pass") return;
  position = playReversi(position, null);
  squares[focusSquare].focus();
  advance("あなたはパス。");
});
reset.addEventListener("click", restart);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    ++generation;
    engine?.dispose();
    void initialization?.then(
      (loaded) => loaded.dispose(),
      () => {},
    );
  }
});
void restart();
