/** Bit 0 is a1; the next bit is b1. A pass is `null`, never a board square. */
export interface ReversiPosition {
  black: bigint;
  white: bigint;
  turn: "black" | "white";
}

const BOARD = (1n << 64n) - 1n;
const NOT_A = 0xfefefefefefefefen;
const NOT_H = 0x7f7f7f7f7f7f7f7fn;

export function initialReversiPosition(): ReversiPosition {
  return {
    black: (1n << 28n) | (1n << 35n),
    white: (1n << 27n) | (1n << 36n),
    turn: "black",
  };
}

export function mover(position: ReversiPosition): [bigint, bigint] {
  if (
    !position ||
    typeof position.black !== "bigint" ||
    typeof position.white !== "bigint" ||
    position.black < 0n ||
    position.white < 0n ||
    (position.black | position.white) > BOARD ||
    (position.black & position.white) !== 0n ||
    (position.turn !== "black" && position.turn !== "white")
  ) {
    throw new RangeError("Invalid Reversi position");
  }
  return position.turn === "black"
    ? [position.black, position.white]
    : [position.white, position.black];
}

function shift(bits: bigint, direction: number): bigint {
  switch (direction) {
    case 0:
      return (bits & NOT_H) << 1n;
    case 1:
      return (bits & NOT_A) >> 1n;
    case 2:
      return (bits << 8n) & BOARD;
    case 3:
      return bits >> 8n;
    case 4:
      return ((bits & NOT_H) << 9n) & BOARD;
    case 5:
      return ((bits & NOT_A) << 7n) & BOARD;
    case 6:
      return (bits & NOT_H) >> 7n;
    default:
      return (bits & NOT_A) >> 9n;
  }
}

export function legalMask(player: bigint, opponent: bigint): bigint {
  let moves = 0n;
  for (let direction = 0; direction < 8; direction++) {
    let hit = shift(player, direction) & opponent;
    for (let distance = 0; distance < 5; distance++) {
      hit |= shift(hit, direction) & opponent;
    }
    moves |= shift(hit, direction);
  }
  return moves & (BOARD ^ (player | opponent));
}

export function reversiLegalMoves(position: ReversiPosition): number[] {
  const legal = legalMask(...mover(position));
  const moves: number[] = [];
  for (let square = 0; square < 64; square++) {
    if ((legal & (1n << BigInt(square))) !== 0n) moves.push(square);
  }
  return moves;
}

export function playReversi(position: ReversiPosition, move: number | null): ReversiPosition {
  const [player, opponent] = mover(position);
  const nextTurn = position.turn === "black" ? "white" : "black";
  const legal = legalMask(player, opponent);
  if (move === null) {
    if (legal !== 0n) throw new RangeError("Cannot pass when a Reversi move is legal");
    if (legalMask(opponent, player) === 0n) throw new RangeError("Reversi game is over");
    return { ...position, turn: nextTurn };
  }
  if (!Number.isInteger(move) || move < 0 || move >= 64) {
    throw new RangeError("Invalid Reversi square");
  }
  const placed = 1n << BigInt(move);
  if ((legal & placed) === 0n) throw new RangeError("Illegal Reversi move");
  let flipped = 0n;
  for (let direction = 0; direction < 8; direction++) {
    let hit = shift(placed, direction);
    let captured = 0n;
    while ((hit & opponent) !== 0n) {
      captured |= hit;
      hit = shift(hit, direction);
    }
    if ((hit & player) !== 0n) flipped |= captured;
  }
  const updatedPlayer = player | placed | flipped;
  const updatedOpponent = opponent ^ flipped;
  return position.turn === "black"
    ? { black: updatedPlayer, white: updatedOpponent, turn: nextTurn }
    : { black: updatedOpponent, white: updatedPlayer, turn: nextTurn };
}
