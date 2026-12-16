import {
  handPieceTypes,
  isPromotableRank,
  JishogiDeclarationResult,
  JishogiDeclarationRule,
  judgeJishogiDeclaration,
  movableDirections,
  MoveType,
  Piece,
  PieceType,
  resolveMoveType,
  reverseColor,
  Square,
} from "tsshogi";
import type { Move, Position } from "tsshogi";
import { resultForLine } from "./skill.js";
import type { SearchInfo, SearchResult } from "./types.js";

function* targets(pos: Position, from: Square, piece: Piece) {
  for (const dir of movableDirections(piece)) {
    let to = from.neighbor(dir);
    while (to.valid) {
      const blocker = pos.board.at(to);
      if (blocker?.color !== piece.color) yield to;
      if (blocker || resolveMoveType(piece, dir) !== MoveType.LONG) break;
      to = to.neighbor(dir);
    }
  }
}

function* legalMoves(pos: Position, checksOnly = false): Generator<Move> {
  const side = pos.color;
  const sources = pos.board.listSquaresByColor(side);
  // Test king escapes first when deciding if a check is mate.
  const king = sources.findIndex((sq) => pos.board.at(sq)!.type === PieceType.KING);
  if (king > 0) [sources[0], sources[king]] = [sources[king], sources[0]];
  for (const from of sources) {
    const piece = pos.board.at(from)!;
    for (const to of targets(pos, from, piece)) {
      const move = pos.createMove(from, to)!;
      if (pos.isValidMove(move)) yield move;
      if (
        piece.isPromotable() &&
        (isPromotableRank(side, from.rank) || isPromotableRank(side, to.rank))
      ) {
        const promoted = move.withPromote();
        if (pos.isValidMove(promoted)) yield promoted;
      }
    }
  }

  // A drop cannot uncover a check. Trace attacks backwards from the opposing king.
  const opponent = reverseColor(side);
  for (const type of handPieceTypes) {
    if (!pos.hand(side).count(type) || (checksOnly && type === PieceType.PAWN)) continue;
    const squares = checksOnly
      ? targets(pos, pos.board.findKing(opponent)!, new Piece(opponent, type))
      : Square.all;
    for (const to of squares) {
      if (pos.board.at(to)) continue;
      const drop = pos.createMove(type, to)!;
      if (pos.isValidMove(drop)) yield drop;
    }
  }
}

function immediateWin(pos: Position): string | undefined {
  if (
    judgeJishogiDeclaration(JishogiDeclarationRule.GENERAL27, pos, pos.color) ===
    JishogiDeclarationResult.WIN
  )
    return "win";
  for (const move of legalMoves(pos, true)) {
    pos.doMove(move, { ignoreValidation: true });
    const mate = pos.checked && legalMoves(pos).next().done;
    pos.undoMove(move);
    if (mate) return move.usi;
  }
}

function allowsWin(pos: Position, move: Move) {
  pos.doMove(move, { ignoreValidation: true });
  const loses = !!immediateWin(pos);
  pos.undoMove(move);
  return loses;
}

// A tactical override outside MultiPV has no engine evaluation or predicted reply.
function override(best: SearchResult, move: string, mate: number | null): SearchResult {
  return {
    ...best,
    bestMove: move,
    ponder: undefined,
    multiPV: undefined,
    score: null,
    mate,
    pv: move === "win" ? [] : [move],
  };
}

export async function guardMove(
  pos: Position,
  best: SearchResult,
  selected: SearchResult,
  lines: ReadonlyMap<number, SearchInfo>,
  cancelled: () => boolean,
): Promise<SearchResult> {
  if (best.bestMove === "win") return best;
  const win = immediateWin(pos);
  if (win) {
    if (best.bestMove === win) return best;
    return override(best, win, win === "win" ? null : 1);
  }
  if (best.bestMove === "resign") return best;
  const move = pos.createMoveByUSI(selected.bestMove);
  if (move && pos.isValidMove(move) && !allowsWin(pos, move)) return selected;
  if (selected !== best && !allowsWin(pos, pos.createMoveByUSI(best.bestMove)!)) return best;

  const tried = new Set([best.bestMove, selected.bestMove]);
  for (const line of lines.values()) {
    const usi = line.pv[0];
    if (line.depth !== best.depth || tried.has(usi)) continue;
    tried.add(usi);
    if (!allowsWin(pos, pos.createMoveByUSI(usi)!)) return resultForLine(best, line);
  }

  // A short search may omit the only defence. Yield to the UI during long
  // scans in lost positions with many possible drops.
  let start = performance.now();
  for (const other of legalMoves(pos)) {
    if (!tried.has(other.usi) && !allowsWin(pos, other)) return override(best, other.usi, null);
    if (performance.now() - start >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return best;
      start = performance.now();
    }
  }
  return best;
}
