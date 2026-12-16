// SPDX-License-Identifier: GPL-3.0-only
import { createRequire } from "node:module";
import { bridge } from "./bridge.js";
const require = createRequire(import.meta.url);
process.on("disconnect", () => process.exit());
process.on(
  "message",
  bridge(
    ({ width }) => require("../../engine/yaneuraou/bin/node/" + width + "/yaneuraou.cjs")(),
    (line) => process.send!(line),
  ),
);
