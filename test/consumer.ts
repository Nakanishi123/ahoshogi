import {
  createEngine,
  skillLevels,
  type SkillLevel,
  type SearchResult,
  type Backend,
  type Model,
} from "ahoshogi";
import { yaneuraou } from "ahoshogi-yaneuraou";
const selected: Model = "chinpansy3";
const level: SkillLevel = 3;
const engines: (Backend | undefined)[] = [undefined, yaneuraou];
for (const backend of engines) {
  const engine = await createEngine({ model: selected, level: "normal", backend });
  try {
    const result: SearchResult = await engine.search({ level, moves: ["7g7f"] });
    if (!result.bestMove || result.depth < 1 || result.depth > skillLevels[level].depth)
      throw Error("Missing move");
    console.log(backend ? "YaneuraOu" : "Built-in", result.bestMove, result.depth);
  } finally {
    engine.dispose();
  }
}
