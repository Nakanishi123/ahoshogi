import type { SearchInfo } from "./types.js";
import { Position } from "tsshogi";

export function positionCommand(position: string, moves: readonly string[]) {
  if (typeof position !== "string" || !Array.isArray(moves))
    throw new TypeError("Expected SFEN and USI moves");
  const start = position === "startpos";
  const sfen = position.replace(/^sfen /, "");
  if (
    !start &&
    (!/^[^\s]+ [bw] [^\s]+ [1-9]\d*$/.test(sfen) ||
      (sfen.split(" ")[0].match(/K/g) || []).length !== 1 ||
      (sfen.split(" ")[0].match(/k/g) || []).length !== 1)
  )
    throw Error("Invalid SFEN");
  const board = start ? new Position() : Position.newBySFEN(sfen);
  if (!board) throw Error("Invalid SFEN");
  for (const [i, usi] of moves.entries()) {
    if (typeof usi !== "string" || !/^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/.test(usi))
      throw Error("Invalid USI move at index " + i);
    const move = board.createMoveByUSI(usi);
    if (!move || !board.doMove(move)) throw Error("Illegal move at index " + i + ": " + usi);
  }
  const cmd =
    "position " +
    (start ? "startpos" : "sfen " + sfen) +
    (moves.length ? " moves " + moves.join(" ") : "");
  return { cmd, board };
}

export function parseInfo(line: string): Partial<SearchInfo> {
  const list = line.split(/\s+/);
  if (list[1] === "string") return {};
  const data: Partial<SearchInfo> = {};
  for (const key of ["time", "depth", "nodes", "nps"] as const) {
    const i = list.indexOf(key);
    if (i > 0 && Number.isFinite(Number(list[i + 1])))
      data[key === "time" ? "elapsedMs" : key] = Number(list[i + 1]);
  }
  const rank = list.indexOf("multipv");
  if (rank > 0) data.multiPV = Number(list[rank + 1]);
  const score = list.indexOf("score");
  if (score > 0) {
    const value = list[score + 2];
    if (list[score + 1] === "cp") {
      data.score = Number(value);
      data.mate = null;
    }
    if (list[score + 1] === "mate") {
      data.score = null;
      data.mate = value === "+" || value === "-" ? value : Number(value);
    }
  }
  const pv = list.indexOf("pv");
  if (pv > 0) data.pv = list.slice(pv + 1);
  return data;
}
