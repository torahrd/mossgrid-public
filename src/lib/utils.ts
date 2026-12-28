import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// globals.css の @theme に登録した独自トークンを tailwind-merge に教える。
// 教えないと `text-small` / `text-body` などを「文字色」と見なし、同じ cn() の中の
// `text-ink-muted` と衝突して文字の大きさの方が黙って落ちる(実測)。
// 名前の正本は globals.css の --text-* / --font-* / --tracking-*。
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["name", "nav", "body", "small", "mark", "feature", "display", "bar", "lead", "anon", "consent", "cta", "sample", "plan", "plan-big", "price", "note"],
      font: ["latin", "ui", "anon"],
      tracking: ["latin", "name", "jp"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
