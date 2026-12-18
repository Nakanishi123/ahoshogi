import { cpSync, mkdirSync, rmSync } from "node:fs";
const source = ".work/engines/mahjong";
const dist = "dist/mahjong";
rmSync(dist + "/sdk", { recursive: true, force: true });
cpSync(source + "/sdk", dist + "/sdk", { recursive: true });
mkdirSync(dist + "/models", { recursive: true });
for (const variant of ["three", "four", "fourH"]) {
  const name = "/models/" + variant + "-q4.mikiriq";
  cpSync(source + name, dist + name);
}
