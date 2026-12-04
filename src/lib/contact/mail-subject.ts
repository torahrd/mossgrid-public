// メールの件名の先頭(お問い合わせの通知・確認コードで共通)。
//
// サービス名の正本は `@/components/hf/tokens` の `SERVICE`(React に依らない定数だけのファイル。
// `@/components/hf` の入口からは読まない: 入口は React の部品を連れて来る)。
// 秘密を持たない定数なので `server-only` は付けない。件名の先頭は、2 種のメールで食い違わないよう 1 か所に置く。
import { SERVICE } from "@/components/hf/tokens";

/** 件名の先頭。使う側が、後ろに半角の空白 1 つを置いて件名を続ける。 */
export const MAIL_SUBJECT_PREFIX = `【${SERVICE}】`;
