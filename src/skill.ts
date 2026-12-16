import type { Level, SearchInfo, SearchResult } from "./types.js";

function skill(
  depth: number,
  timeMs: number,
  candidates: number,
  temperature: number,
  maxLoss: number,
) {
  return Object.freeze({ depth, timeMs, candidates, temperature, maxLoss });
}

// Temperatures and loss limits are in the engine's USI cp scale, not Elo.
export const skillLevels = Object.freeze({
  1: skill(3, 150, 8, 85, 150),
  2: skill(4, 200, 8, 65, 120),
  3: skill(4, 250, 6, 50, 100),
  4: skill(5, 300, 6, 38, 80),
  5: skill(6, 350, 4, 28, 60),
  6: skill(8, 650, 4, 20, 45),
  7: skill(9, 1000, 3, 14, 30),
  8: skill(12, 1500, 3, 9, 20),
  9: skill(64, 3500, 2, 4, 10),
  10: skill(64, 10000, 1, 0, 0),
});
export const levels = Object.freeze({
  easy: skillLevels[1],
  normal: skillLevels[5],
  hard: skillLevels[8],
  max: skillLevels[10],
});

export function preset(level: Level) {
  if (typeof level === "number" && Object.hasOwn(skillLevels, level)) return skillLevels[level];
  if (typeof level === "string" && Object.hasOwn(levels, level)) return levels[level];
  throw new RangeError("Unknown level: " + level);
}

export type Skill = ReturnType<typeof skill>;

export function resultForLine(best: SearchResult, line: SearchInfo): SearchResult {
  const [bestMove, ponder] = line.pv;
  const { score, mate, multiPV, pv } = line;
  return { ...best, score, mate, multiPV, pv, bestMove, ponder };
}

// Only compare exact, same-depth root scores. A different bestmove at the end of
// an interrupted iteration invalidates the set. Keep the engine's decision then.
export function chooseLine(
  best: SearchResult,
  lines: ReadonlyMap<number, SearchInfo>,
  limits: Skill,
  random: () => number,
): SearchResult {
  const top = lines.get(1);
  if (
    !limits.temperature ||
    !top ||
    top.pv[0] !== best.bestMove ||
    top.depth !== best.depth ||
    top.score === null ||
    top.score !== best.score ||
    top.mate !== null
  )
    return best;
  const choices = [{ result: best, weight: 1 }];
  const seen = new Set([best.bestMove]);
  const maxLoss = top.score >= 600 ? Math.min(limits.maxLoss, 40) : limits.maxLoss;
  let total = 1;
  for (let rank = 2; rank <= limits.candidates; rank++) {
    const line = lines.get(rank);
    if (!line || line.depth !== top.depth) break;
    const [move] = line.pv;
    if (line.score === null || line.mate !== null || !move || seen.has(move)) continue;
    const loss = top.score - line.score;
    if (!(loss >= 0 && loss <= maxLoss)) continue;
    seen.add(move);
    const weight = Math.exp(-loss / limits.temperature);
    choices.push({ result: resultForLine(best, line), weight });
    total += weight;
  }
  if (choices.length === 1) return best;
  const sample = random();
  if (!(sample >= 0 && sample < 1)) throw new RangeError("random() must return a number in [0, 1)");
  let draw = sample * total;
  for (const choice of choices) {
    draw -= choice.weight;
    if (draw < 0) return choice.result;
  }
  return best;
}
