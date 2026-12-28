"use client";

// portfolio/workspace/LeaveDialog.tsx — 保存していない変更がある時に、離れる前に聞く窓(spec §19.6)。

import { Btn, Modal, TextButton } from "@/components/hf";

export function LeaveDialog({
  saving,
  onSave,
  onSkip,
  onStay,
}: {
  saving: boolean;
  onSave: () => void;
  onSkip: () => void;
  onStay: () => void;
}) {
  // 保存の途中は、窓のどれも動かさない(保存が済むと離れるので、その間に「閉じる」を受けると、留まったのに離れる)。
  const idle = (run: () => void) => () => {
    if (!saving) run();
  };
  return (
    // メニューの窓(z-50)の上に重ねる。
    <div className="fixed inset-0 z-60">
      <Modal title="保存していない変更があります" onClose={idle(onStay)}>
        <p className="font-ui text-body leading-[1.7] text-ink">保存せずに進むと、変更は消えます。</p>
        <div className="mt-6">
          <Btn label={saving ? "保存中…" : "保存して進む"} full disabled={saving} onClick={onSave} />
        </div>
        <div className="mt-2 text-center">
          <TextButton variant="ink" onClick={idle(onSkip)}>
            保存せずに進む
          </TextButton>
        </div>
      </Modal>
    </div>
  );
}
