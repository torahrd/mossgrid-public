// hf — High Fidelity shared primitives (ported from design/handoff hf-kit.jsx).
// Frame / URLBar are intentionally NOT ported (artboard chrome, not app UI).
//
// Server (pure display): primitives.tsx
// Client (state / handlers): interactive.tsx
//
// DESIGN-IMPL で dead export を撤去した（実測で外部参照ゼロ）:
//   Dropdown / SimLink / OTP / hf 側の PortfolioHeader・PortfolioFooter
//   —— いずれも handoff 由来のプレビュー用で、アプリ側は自前の実装を持っている。

export { ARTIST, SERVICE } from "./tokens";

export {
  Caption,
  Label,
  Heading,
  StepDots,
  Toast,
  Wordmark,
  Notice,
  TextButton,
} from "./primitives";

export { Field, Btn, BtnLink, Modal, PILL_XS } from "./interactive";
export { Drawer } from "./Drawer";

// セッション切れの文(押すとログインの画面へ。本人の画面と窓で共通)。
export { SessionExpiredMessage } from "./SessionExpiredMessage";
