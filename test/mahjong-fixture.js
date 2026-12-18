import Majiang from "@kobalab/majiang-core";

export function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// Game に渡す直前に同じ136枚を並べ直す。グローバルな Math.random は変更しない。
export function fixedWall(seed) {
  const random = randomSource(seed);
  return (rule) => {
    const wall = new Majiang.Shan(rule);
    const tiles = wall._pai.sort();
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    wall._baopai = [tiles[4]];
    wall._fubaopai = [tiles[9]];
    return wall;
  };
}
