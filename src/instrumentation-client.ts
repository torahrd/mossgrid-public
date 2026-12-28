// Next が client で動き出す前に 1 回だけ走る(Next の決まった名前のファイル)。
import { installLeaveGuard } from "@/lib/portfolio/leave-guard";

installLeaveGuard();
