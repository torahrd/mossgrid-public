// 規約 `/terms`・プライバシー `/privacy` に出す運営者の情報(公開のページに出る値)。
// 値は運営者が公開すると決めたものだけを入れる。推測で書かない。
// 運営者の出し方は 2 つの形(`kind`)のどちらか。差し替えはこの定数だけで済み、文は LegalParts の
// `OperatorIntro` が `kind` で出し分ける。

export type OperatorContact = {
  /** 窓口として画面に出す文字列。 */
  text: string;
  /** 窓口を押せるリンクにするときの href(`mailto:` など)。リンクにしないときは null。 */
  href: string | null;
};

export type Operator =
  | {
      /** 運営者の名前を載せる形。 */
      kind: "named";
      name: string;
      /** 住所そのもの、または「求めがあれば、遅滞なくお答えします。」のような出し方の文。 */
      addressLine: string;
      contact: OperatorContact;
    }
  | {
      /** 名前と住所を載せず、窓口だけを載せる形。 */
      kind: "contactOnly";
      contact: OperatorContact;
    };

export const OPERATOR: Operator = {
  kind: "contactOnly",
  contact: { text: "mossgrid.support@gmail.com", href: "mailto:mossgrid.support@gmail.com" },
};
