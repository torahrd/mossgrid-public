// hf — High Fidelity shared primitives (ported from design/handoff hf-kit.jsx).
// Frame / URLBar are intentionally NOT ported (artboard chrome, not app UI).
//
// Server (pure display): primitives.tsx
// Client (state / handlers): interactive.tsx
//
// DESIGN-IMPL で dead export を撤去した（実測で外部参照ゼロ）:
//   Dropdown / SimLink / OTP / hf 側の PortfolioHeader・PortfolioFooter
//   —— いずれも handoff 由来のプレビュー用で、アプリ側は自前の実装を持っている。
// TONES / hfLighten は primitives 内部専用になったため再輸出しない。

export { ARTIST, SERVICE } from "./tokens";

export {
  Img,
  Caption,
  Label,
  Heading,
  StepDots,
  Toast,
  Wordmark,
  AnonNav,
  Notice,
  TextButton,
} from "./primitives";

export { Field, Btn, Modal } from "./interactive";

// セッション切れの文(押すとログインの画面へ。本人の画面と窓で共通)。
export { SessionExpiredMessage } from "./SessionExpiredMessage";

// ダイアログ（Modal / 本人ドロワー）のキーボード・フォーカス契約。
export { useDialogA11y } from "./use-dialog-a11y";
