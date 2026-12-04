// anon/QuietLink.tsx — `/deletion-status`(方向B)の再登録導線リンク(B9)。
//
// hover は CSS で表現するので state を持たず、Server Component のまま使える。
// 下線リンク(Inter 400)。

import Link from "next/link";

export function QuietLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="group relative inline-flex items-center gap-2 border-b border-line py-1 font-latin text-body font-normal tracking-latin text-ink no-underline transition-colors before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      {label}{" "}
      <span className="font-latin text-body text-ink-muted" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
