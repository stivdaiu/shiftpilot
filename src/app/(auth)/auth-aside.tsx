"use client";

import { useTranslations } from "next-intl";

// The example on the right of login and signup (desktop only). A client component, so
// the layout never waits for the language on a navigation.
export function AuthAside() {
  const t = useTranslations("auth.aside");
  return (
    <aside className="hidden flex-col justify-center gap-8 bg-panel p-12 text-[#c9d2e0] lg:flex">
      <div className="max-w-md rounded-xl bg-white/[0.06] p-5 ring-1 ring-white/10">
        <p className="text-sm text-[#8a97ad]">{t("request")}</p>
        <p className="mt-1 text-xl font-semibold text-white">{t("who")}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-[#8a97ad]">{t("daysLeft")}</dt>
            <dd className="type-condensed text-2xl font-bold text-white">13</dd>
          </div>
          <div>
            <dt className="text-[#8a97ad]">{t("othersOff")}</dt>
            <dd className="type-condensed text-2xl font-bold text-white">
              {t("othersOffValue")}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-[#8a97ad]">{t("cover")}</dt>
            <dd className="font-semibold text-white">{t("coverValue")}</dd>
          </div>
        </dl>
        <p className="mt-5 inline-flex rounded-md bg-amber px-3 py-1.5 text-sm font-semibold text-on-amber">
          {t("suggested")}
        </p>
      </div>
      <p className="max-w-md text-lg leading-relaxed">{t("tagline")}</p>
    </aside>
  );
}
