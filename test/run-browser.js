import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { testBrowser } from "./browser.js";

// A consumer fixture under the checkout uses package self-resolution, without a second install.
mkdirSync(".work", { recursive: true });
const root = mkdtempSync(resolve(".work", "browser-"));
try {
  const only = process.argv[2];
  if (only !== undefined && only !== "chromium" && only !== "webkit") {
    throw Error("expected chromium or webkit");
  }
  await testBrowser(root, only);
} finally {
  rmSync(root, { recursive: true, force: true });
}
