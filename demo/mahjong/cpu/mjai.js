// majiang-core は色を先頭に、MJAI は数字を先頭に書く。
export function tile(p) {
  if (!p) return "?";
  if (p[0] === "z") return "_ESWNPFC"[p[1]];
  return p[1] === "0" ? "5" + p[0] + "r" : p[1] + p[0];
}

export function handTiles(hand) {
  return [...hand.split(",")[0].matchAll(/([mpsz])(\d+)/g)].flatMap(([, suit, digits]) =>
    [...digits].map((n) => tile(suit + n)),
  );
}

export function meld(m, actor) {
  const consumed = [...m.matchAll(/\d/g)].map(([n]) => tile(m[0] + n));
  const mark = m.search(/[+=-]/);
  if (mark < 0) return { type: "ankan", actor, consumed };
  if (consumed.length === 4 && mark === 4) {
    return { type: "kakan", actor, pai: consumed.pop(), consumed };
  }
  const target = (actor + "_+=-".indexOf(m[mark])) % 4;
  const [pai] = consumed.splice(mark - 2, 1);
  const type =
    consumed.length === 3
      ? "daiminkan"
      : /^(.)\1\1/.test(m.slice(1).replaceAll("0", "5"))
        ? "pon"
        : "chi";
  return { type, actor, target, pai, consumed };
}

export function discard(p, actor) {
  return {
    type: p.endsWith("*") ? "reach_dahai" : "dahai",
    actor,
    pai: tile(p),
    tsumogiri: p.includes("_"),
  };
}

export function sameAction(a, b) {
  if (!b || !["type", "actor", "target", "pai", "tsumogiri", "reason"].every((k) => a[k] === b[k]))
    return false;
  if (!a.consumed) return b.consumed === undefined;
  if (!Array.isArray(b.consumed) || b.consumed.length !== a.consumed.length) return false;
  const tiles = [...b.consumed].sort();
  return [...a.consumed].sort().every((p, i) => p === tiles[i]);
}
