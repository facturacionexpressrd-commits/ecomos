"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";

export function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(text).then(() => setState("ok"), () => setState("fail"))}
      className="rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700"
    >
      {t(state === "ok" ? "content.copied" : state === "fail" ? "content.copyFail" : "content.copy")}
    </button>
  );
}
