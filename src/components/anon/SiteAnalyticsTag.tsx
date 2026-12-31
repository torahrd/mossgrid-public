"use client";

// Google アナリティクスの読み込み・page_view・停止(spec §19.3)。
// 履歴の変化で送られる page_view は、URL の全体(query と作家のページの URL)を載せるので使わない。
// page_view は 1 画面に 1 回、送ってよい形の URL だけで自分で送る。

import { useEffect } from "react";

import { GA_MEASUREMENT_ID, pageLocation, pageReferrer, PUBLIC_PAGES } from "@/lib/analytics/site-analytics";

const DISABLE_KEY = `ga-disable-${GA_MEASUREMENT_ID}`;

type GaWindow = Record<string, unknown> & { dataLayer?: unknown[] };
const gaWindow = () => window as unknown as GaWindow;

/** 直前の案内ページの URL。null = この文書でまだ始めていない。"" = 計測の外から来た。 */
let from: string | null = null;

/** gtag.js の読み込みが済んだか(失敗も含む。失敗した JS は動かない)。 */
let settled = false;

// gtag は配列でなく arguments を積む(配列だと gtag.js が命令として読まない)。
const gtag: (...args: unknown[]) => void = function () {
  // eslint-disable-next-line prefer-rest-params
  gaWindow().dataLayer!.push(arguments);
};

/**
 * 読み込みの途中で計測の外のページへ出たら、gtag.js を止めて文書を作り直す。
 * gtag.js は、動き始めた時の URL を診断の送信に載せるので、そこで動き始めさせない。
 */
function abortIfOutside() {
  if (settled || PUBLIC_PAGES.includes(location.pathname)) return;
  // reload だけだと、新しい応答が届くまで今の文書が生きていて、その間に gtag.js が動く。
  window.stop();
  location.reload();
}

function load() {
  // 1 つ目 = 履歴の変化による page_view、2 つ目 = サイト内検索、3 つ目 = フォームの操作(送信先の URL を載せる)。
  // どれも URL の query の値を送る。
  gaWindow().dataLayer = [{ "gtm.blocklist": ["ccd_em_page_view", "ccd_em_site_search", "ccd_em_form"] }];
  // gtag.js は "js" の時点で、下の config を待たずに自分で始めて page_view を送ることがある(URL の全体が載る)。止める値は先に渡す。
  gtag("set", { allow_google_signals: false, allow_ad_personalization_signals: false, send_page_view: false });
  gtag("js", new Date());
  gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  script.onload = script.onerror = () => {
    settled = true;
  };
  // 「戻る」では URL が先に変わり、画面の描き直し(下の後始末)は次の画面が届いた後になるので、URL の変化で見る。
  window.addEventListener("popstate", abortIfOutside);
  document.head.appendChild(script);
}

/** 文書の着地が計測の外のページなら、その来訪元は送らない。 */
function firstReferrer(): string {
  const [nav] = performance.getEntriesByType("navigation");
  return nav && new URL(nav.name).pathname === location.pathname
    ? pageReferrer(document.referrer, location.origin)
    : "";
}

function setDisabled(disabled: boolean) {
  gaWindow()[DISABLE_KEY] = disabled;
}

/**
 * `title` は、この案内ページの題。gtag.js は送る時の document.title を読むので、読み込みの前に次のページへ移ると、
 * 前のページの分に次のページの題が載る。渡された題で固定する。
 */
export function SiteAnalyticsTag({ title }: { title: string }) {
  useEffect(() => {
    const here = pageLocation(location.href);
    const referrer = from ?? firstReferrer();
    if (from === null) load();
    setDisabled(false);
    // 計測の外にいた時間を閲覧の時間に入れないため、離れる時に blur・戻る時に focus を知らせる。
    window.dispatchEvent(new Event("focus"));
    gtag("set", { page_location: here, page_referrer: referrer, page_title: title });
    gtag("event", "page_view");
    return () => {
      window.dispatchEvent(new Event("blur"));
      setDisabled(true);
      from = PUBLIC_PAGES.includes(location.pathname) ? here : "";
      // popstate の起きない移り(リンクなど)の分。
      abortIfOutside();
    };
  }, [title]);
  return null;
}
