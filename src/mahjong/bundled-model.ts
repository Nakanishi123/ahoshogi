export function bundledQ4(variant: "three" | "four" | "fourH"): URL {
  switch (variant) {
    case "three":
      return new URL("./models/three-q4.mikiriq", import.meta.url);
    case "four":
      return new URL("./models/four-q4.mikiriq", import.meta.url);
    case "fourH":
      return new URL("./models/fourH-q4.mikiriq", import.meta.url);
  }
}
