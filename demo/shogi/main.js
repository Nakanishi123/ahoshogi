import { createEngine } from "ahoshogi";
import {
  Color,
  handPieceTypes,
  isPromotableRank,
  movableDirections,
  MoveType,
  PieceType,
  Position,
  resolveMoveType,
  Square,
  standardPieceName,
} from "tsshogi";

const board = document.querySelector("#shogi-board");
const status = document.querySelector("#shogi-status");
const ply = document.querySelector("#shogi-ply");
const lastLabel = document.querySelector("#shogi-last");
const reset = document.querySelector("#shogi-reset");
const promotion = document.querySelector("#shogi-promotion");
const promote = document.querySelector("#shogi-promote");
const unpromoted = document.querySelector("#shogi-unpromoted");
const cancel = document.querySelector("#shogi-cancel");
const ranks = "一二三四五六七八九";
const glyphs = { promLance: "杏", promKnight: "圭", promSilver: "全", dragon: "龍" };
const promotedPieces = new Set([
  PieceType.PROM_PAWN,
  PieceType.PROM_LANCE,
  PieceType.PROM_KNIGHT,
  PieceType.PROM_SILVER,
  PieceType.HORSE,
  PieceType.DRAGON,
]);
const squares = [];
const hands = [];
let position = new Position();
let legal = new Map();
let focusIndex = Square.newByUSI("7g").index;
let phase = "loading";
let generation = 0;
let movesPlayed = [];
let lastMove;
let selectedSource;
let choices = [];
let engine;
let initialization;
let request;

function squareName(square) {
  return square.file + ranks[square.rank - 1];
}

function sideName(color) {
  return color === Color.BLACK ? "先手" : "後手";
}

function positionKey() {
  return position.sfen;
}

function sourceKey(from) {
  return typeof from === "string" ? from : from.usi;
}

// Generate destinations from the movement rules; tsshogi decides whether each move is legal.
function availableMoves() {
  const moves = new Map();
  const include = (move) => {
    if (!position.isValidMove(move)) return;
    const key = sourceKey(move.from);
    if (!moves.has(key)) moves.set(key, []);
    moves.get(key).push(move);
  };
  for (const from of position.board.listSquaresByColor(position.color)) {
    const piece = position.board.at(from);
    for (const direction of movableDirections(piece)) {
      for (let to = from.neighbor(direction); to.valid; to = to.neighbor(direction)) {
        const blocker = position.board.at(to);
        if (blocker?.color !== piece.color) {
          const move = position.createMove(from, to);
          include(move);
          if (
            piece.isPromotable() &&
            (isPromotableRank(piece.color, from.rank) || isPromotableRank(piece.color, to.rank))
          )
            include(move.withPromote());
        }
        if (blocker || resolveMoveType(piece, direction) !== MoveType.LONG) break;
      }
    }
  }
  for (const type of handPieceTypes) {
    if (!position.hand(position.color).count(type)) continue;
    for (const to of Square.all) {
      if (!position.board.at(to)) include(position.createMove(type, to));
    }
  }
  return moves;
}

function chooseSource(source) {
  if (phase !== "human" || !legal.has(source)) return;
  selectedSource = selectedSource === source ? undefined : source;
  render("human", turnMessage());
}

function chooseSquare(square) {
  if (phase !== "human") return;
  const destinations = legal.get(selectedSource)?.filter((move) => move.to.equals(square)) ?? [];
  if (destinations.length === 1) {
    play(destinations[0]);
  } else if (destinations.length > 1) {
    choices = destinations;
    render("promotion", "成るか、成らないかを選んでください。");
    promote.focus();
  } else if (legal.has(square.usi)) {
    chooseSource(square.usi);
  } else if (selectedSource) {
    selectedSource = undefined;
    render("human", turnMessage());
  }
}

function setFocus(index) {
  squares[focusIndex].button.tabIndex = -1;
  focusIndex = index;
  squares[index].button.tabIndex = 0;
}

for (let row = 0; row < 9; row++) {
  const line = document.createElement("div");
  line.className = "row";
  line.setAttribute("role", "row");
  for (let col = 0; col < 9; col++) {
    const square = Square.newByXY(col, row);
    const cell = document.createElement("div");
    cell.setAttribute("role", "gridcell");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shogi-square";
    button.dataset.square = square.usi;
    const pieceMark = document.createElement("span");
    pieceMark.className = "shogi-piece";
    pieceMark.setAttribute("aria-hidden", "true");
    button.append(pieceMark);
    button.addEventListener("click", () => chooseSquare(square));
    button.addEventListener("focus", () => setFocus(square.index));
    cell.append(button);
    line.append(cell);
    squares.push({ square, button, pieceMark });
  }
  board.append(line);
}

for (const [color, id] of [
  [Color.BLACK, "#shogi-black-hand"],
  [Color.WHITE, "#shogi-white-hand"],
]) {
  const target = document.querySelector(id);
  const empty = document.createElement("span");
  empty.className = "shogi-empty";
  empty.textContent = "持ち駒なし";
  target.append(empty);
  const entries = handPieceTypes.map((type) => {
    const mark = document.createElement(color === Color.BLACK ? "button" : "span");
    mark.dataset.type = type;
    if (color === Color.BLACK) {
      mark.type = "button";
      mark.addEventListener("click", () => chooseSource(type));
    }
    target.append(mark);
    return { type, mark };
  });
  hands.push({ color, empty, entries });
}

function render(next, message) {
  phase = next;
  status.dataset.phase = phase;
  if (status.textContent !== message) status.textContent = message;
  board.dataset.sfen = position.sfen;
  ply.textContent = movesPlayed.length - 1;
  lastLabel.dataset.usi = lastMove?.usi ?? "";
  lastLabel.textContent = lastMove
    ? sideName(lastMove.color) +
      squareName(lastMove.to) +
      standardPieceName(lastMove.pieceType) +
      (typeof lastMove.from === "string" ? "打" : lastMove.promote ? "成" : "")
    : "開始局面";
  reset.textContent = phase === "error" ? "再試行" : "最初から";
  promotion.hidden = phase !== "promotion";
  const targets = new Set(
    phase === "human" ? legal.get(selectedSource)?.map((move) => move.to.usi) : [],
  );
  for (const { square, button, pieceMark } of squares) {
    const piece = position.board.at(square);
    const target = targets.has(square.usi);
    const selectable = phase === "human" && legal.has(square.usi);
    button.dataset.legal = target;
    button.dataset.selected = square.usi === selectedSource;
    button.dataset.last = Boolean(lastMove?.to.equals(square));
    button.dataset.origin = lastMove?.from instanceof Square && lastMove.from.equals(square);
    button.tabIndex = square.index === focusIndex ? 0 : -1;
    button.setAttribute("aria-disabled", String(!target && !selectable));
    if (piece) {
      button.dataset.piece = piece.type;
      button.dataset.side = piece.color;
      pieceMark.textContent = glyphs[piece.type] ?? standardPieceName(piece.type);
      pieceMark.dataset.promoted = promotedPieces.has(piece.type);
    } else {
      delete button.dataset.piece;
      delete button.dataset.side;
    }
    pieceMark.hidden = !piece;
    const description = piece
      ? sideName(piece.color) + "の" + standardPieceName(piece.type)
      : "空き";
    button.setAttribute(
      "aria-label",
      squareName(square) +
        "、" +
        description +
        (target ? "、指せます" : selectable ? "、選べます" : ""),
    );
  }
  for (const { color, empty, entries } of hands) {
    let visible = 0;
    for (const { type, mark } of entries) {
      const count = position.hand(color).count(type);
      mark.hidden = !count;
      if (count) visible++;
      mark.textContent = standardPieceName(type) + (count > 1 ? " ×" + count : "");
      mark.setAttribute("aria-label", standardPieceName(type) + count + "枚");
      if (color === Color.BLACK) {
        mark.disabled = phase !== "human" || !legal.has(type);
        mark.setAttribute("aria-pressed", String(selectedSource === type));
      }
    }
    empty.hidden = visible > 0;
  }
}

function turnMessage() {
  return position.checked ? "王手です。あなたの番です。" : "あなたの番です。";
}

function finish(message) {
  selectedSource = undefined;
  choices = [];
  render("ended", message);
}

function advance() {
  const key = positionKey();
  const occurrences = [];
  for (const [index, move] of movesPlayed.entries()) {
    if (move.key === key) occurrences.push(index);
  }
  if (occurrences.length >= 4) {
    const cycle = movesPlayed.slice(occurrences.at(-4) + 1);
    for (const color of [Color.BLACK, Color.WHITE]) {
      const moves = cycle.filter((entry) => entry.color === color);
      if (moves.length && moves.every((entry) => entry.check)) {
        finish(
          sideName(color) +
            "の連続王手の千日手です。" +
            (color === Color.BLACK ? "AIの勝ちです。" : "あなたの勝ちです。"),
        );
        return;
      }
    }
    finish("千日手です。引き分けです。");
    return;
  }

  legal = availableMoves();
  if (!legal.size) {
    finish(
      (position.checked ? "詰みです。" : "指せる手がありません。") +
        (position.color === Color.BLACK ? "AIの勝ちです。" : "あなたの勝ちです。"),
    );
  } else if (position.color === Color.BLACK) {
    render("human", turnMessage());
  } else {
    void reply();
  }
}

function play(move) {
  if (!position.doMove(move)) throw Error("Illegal shogi move");
  lastMove = move;
  selectedSource = undefined;
  choices = [];
  movesPlayed.push({ key: positionKey(), color: move.color, check: position.checked });
  advance();
}

async function reply() {
  const token = generation;
  const controller = new AbortController();
  request = controller;
  render("thinking", "AIが考えています…");
  try {
    const { bestMove } = await engine.search({
      position: position.sfen,
      level: "normal",
      timeMs: 260,
      signal: controller.signal,
    });
    if (token !== generation) return;
    if (bestMove === "resign") {
      finish("AIが投了しました。あなたの勝ちです。");
    } else if (bestMove === "win") {
      finish("AIが入玉勝ちを宣言しました。");
    } else {
      const move = position.createMoveByUSI(bestMove);
      if (!move) throw Error("Invalid AI move");
      play(move);
    }
  } catch (error) {
    if (token === generation) showError(error);
  } finally {
    if (request === controller) request = undefined;
  }
}

function showError(error) {
  console.error("Shogi demo:", error);
  engine?.dispose();
  engine = undefined;
  render("error", "AIを動かせませんでした。もう一度お試しください。");
}

async function restart() {
  const token = ++generation;
  request?.abort();
  position = new Position();
  movesPlayed = [{ key: positionKey() }];
  lastMove = undefined;
  selectedSource = undefined;
  choices = [];
  if (!board.contains(document.activeElement)) setFocus(Square.newByUSI("7g").index);
  if (!engine) {
    render("loading", "AIを準備しています…");
    initialization ??= createEngine({ model: "11micro" }).finally(() => {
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

function pickPromotion(usePromotion) {
  if (phase !== "promotion") return;
  const move = choices.find((item) => item.promote === usePromotion);
  if (move) {
    squares[move.to.index].button.focus();
    play(move);
  }
}

function cancelSelection() {
  if (phase === "promotion" || (phase === "human" && selectedSource)) {
    choices = [];
    selectedSource = undefined;
    squares[focusIndex].button.focus();
    render("human", turnMessage());
  }
}

board.addEventListener("keydown", (event) => {
  const row = Math.floor(focusIndex / 9);
  const col = focusIndex % 9;
  const target = {
    ArrowLeft: row * 9 + Math.max(0, col - 1),
    ArrowRight: row * 9 + Math.min(8, col + 1),
    ArrowUp: Math.max(0, row - 1) * 9 + col,
    ArrowDown: Math.min(8, row + 1) * 9 + col,
    Home: event.ctrlKey ? 0 : row * 9,
    End: event.ctrlKey ? 80 : row * 9 + 8,
  }[event.key];
  if (typeof target !== "number") return;
  event.preventDefault();
  squares[target].button.focus();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") cancelSelection();
});
promote.addEventListener("click", () => pickPromotion(true));
unpromoted.addEventListener("click", () => pickPromotion(false));
cancel.addEventListener("click", cancelSelection);
reset.addEventListener("click", restart);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    ++generation;
    request?.abort();
    engine?.dispose();
    void initialization?.then(
      (loaded) => loaded.dispose(),
      () => {},
    );
  }
});
void restart();
