import type { MetadataRoute } from "next";

/**
 * robots.txt。静的(env を読まない・Sitemap 行なし = sitemap は置かない)。
 * `/setup` は末尾 `$`: 前方一致のため `/setup` だと `setup.studio` 等の slug の公開ページまで消える。
 * `/deletion-status` は Disallow にしない(crawler が noindex を読めなくなる)。ページ側の noindex で外す。
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/setup$", "/api/", "/auth/"],
    },
  };
}
