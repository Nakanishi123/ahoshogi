import { cpSync, mkdirSync, rmSync } from "node:fs";
import models from "../src/mahjong/models.json" with { type: "json" };

const source = ".work/engines/mahjong";
const dist = "dist/mahjong";
rmSync(dist + "/sdk", { recursive: true, force: true });
cpSync(source + "/sdk", dist + "/sdk", { recursive: true });
mkdirSync(dist + "/models", { recursive: true });
for (const key of Object.keys(models)) {
  const name = "/models/" + key + ".mikiriq";
  cpSync(source + name, dist + name);
}
