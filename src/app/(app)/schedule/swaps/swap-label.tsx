import { ArrowLeftRight } from "lucide-react";
import { useTranslations } from "next-intl";

// On a shift that is part of an open or accepted swap.
export function SwapLabel() {
  const t = useTranslations("swaps");
  return (
    <span className="flex items-center gap-1 text-[11px] font-medium text-ink">
      <ArrowLeftRight className="size-3 shrink-0" aria-hidden="true" />
      {t("requested")}
    </span>
  );
}
