// 3D の入口(main.js)のうち、画面のコードから使う分だけの型。
export type StageState = "still" | "load" | "wait" | "play" | "pause";
export interface StageOptions { files?: Readonly<Record<string, string>> }
export interface MountedStage { readonly state: StageState; destroy(): void }
export function mount(el: HTMLElement, opt?: StageOptions): MountedStage;
