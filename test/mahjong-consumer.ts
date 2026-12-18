import { createMahjongEngine, type MahjongAnalysis, type MjaiEvent } from "ahoshogi/mahjong";

export async function analyze(events: MjaiEvent[]): Promise<MahjongAnalysis> {
  const engine = await createMahjongEngine({ variant: "fourH", bits: 4, seat: 0 });
  try {
    return await engine.feed(events, { withOutcome: true });
  } finally {
    await engine.close();
  }
}
