// Pages は公開用の固定パスを使い、SDK同梱の重みを別名で出力しない。
export function bundledQ4(variant) {
  return new URL("../models/mahjong/v2612/" + variant + "-q4.mikiriq", location.href);
}
