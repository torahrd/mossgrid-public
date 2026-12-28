// 「戻る」を、Next より先に受ける所。作家画面が、保存していない変更のある間だけ handler を置く。
// `src/instrumentation-client.ts` が Next の起動より前に登録する(後から登録すると Chromium で Next が先に動く)。

let handler: ((event: PopStateEvent) => void) | null = null;

export function setLeaveGuard(next: ((event: PopStateEvent) => void) | null): void {
  handler = next;
}

export function installLeaveGuard(): void {
  window.addEventListener("popstate", (event) => handler?.(event), true);
}
