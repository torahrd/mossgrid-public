import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Claude Design handoff prototypes — porting reference only, not app code.
    "design/**",
    // Claude Code の git worktree(repo 内に repo 全体のコピーができる)。
    // 除外しないと eslint がそのコピーまで走査し、design/** の ignore が
    // パス不一致で効かず lint が落ちる。Stop hook が
    // pnpm lint を回すため、誤爆すると毎回ターンがブロックされる。
    ".claude/**",
    "docs/_harness/**",
  ]),
]);

export default eslintConfig;
