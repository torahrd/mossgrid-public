// anon/links.ts — 匿名の画面の帯・メニュー・フッターの項目と行き先。画面をまたいで使う URL もここに置く。

/** 運営者(開発者本人)の X(spec §19・§20)。「サポート」の行き先。 */
export const OWNER_X_URL = "https://x.com/HToranosuke";

export interface AnonLink {
  label: string;
  href: string;
  /** 外のサイト(新しいタブで開く)。 */
  external?: boolean;
}

const TERMS: AnonLink = { label: "利用規約", href: "/terms" };
const PRIVACY: AnonLink = { label: "プライバシーポリシー", href: "/privacy" };
const SUPPORT: AnonLink = { label: "サポート", href: OWNER_X_URL, external: true };

/** 上の帯の項目。メニューの上の段にも、同じ順で出す。 */
export const BAR_LINKS: ReadonlyArray<AnonLink> = [
  { label: "ログイン", href: "/login" },
  { label: "はじめる", href: "/signup" },
  { label: "サンプル", href: "/#sample" },
  { label: "プラン", href: "/#pricing" },
];

/** メニューの下の段(線の下)。 */
export const MENU_SUB_LINKS: ReadonlyArray<AnonLink> = [TERMS, PRIVACY, SUPPORT];

/** フッターの列。 */
export const FOOTER_COLUMNS: ReadonlyArray<{ title: string; links: ReadonlyArray<AnonLink> }> = [
  {
    title: "プロダクト",
    links: [
      { label: "料金", href: "/#pricing" },
      { label: "サンプル", href: "/#sample" },
    ],
  },
  { title: "トラスト", links: [SUPPORT] },
  {
    title: "法的情報",
    links: [
      PRIVACY,
      TERMS,
      { label: "特定商取引法に基づく表記", href: "/commercial-transactions" },
    ],
  },
];
