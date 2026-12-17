// 規約 `/terms`・プライバシー `/privacy` の第 1 条に出す運営者の名前と、第 16 条・第 13 条の窓口(公開のページに出る値)。
// 値は運営者が公開すると決めたものだけを入れる。推測で書かない。住所は載せない。
// 差し替えはこの定数だけで済む。

export const OPERATOR = {
  name: "原田 虎之介",
  contact: { text: "mossgrid.support@gmail.com", href: "mailto:mossgrid.support@gmail.com" },
} as const satisfies { name: string; contact: { text: string; href: string } };
