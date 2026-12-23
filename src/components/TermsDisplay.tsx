"use client";

import React, { useState } from "react";
import { Download, ExternalLink, Eye, FileText, Languages } from "lucide-react";
import type { ServiceTermItem } from "@/lib/types";

// عرض الشروط والأحكام باللغتين (طلب أحمد 2026-12-22): مبدل عربي/English،
// بنود مرقمة باتجاه اللغة، وبند بلا ترجمة يظهر بلغته المتاحة مع تصريح،
// وملف الشروط PDF إن رُفع في الإعداد يظهر عرضًا وتنزيلًا. لا ترجمة مخترعة.
export function TermsDisplay({
  terms,
  termsFile,
  serviceId,
  showTitle = true,
}: {
  terms: ServiceTermItem[];
  termsFile?: { fileName: string; mimeType: string; size: number } | null;
  serviceId: string;
  showTitle?: boolean;
}) {
  const [lang, setLang] = useState<"ar" | "en">("ar");
  const active = terms
    .filter((t) => t.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const fileUrl = `/api/services/${serviceId}/terms-file`;
  const sizeKb = termsFile ? Math.max(1, Math.round(termsFile.size / 1024)) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {showTitle ? (
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#1B8354]" />
            {lang === "ar" ? "الشروط والأحكام" : "Terms and Conditions"}
          </h3>
        ) : (
          <span />
        )}
        <div
          className="inline-flex items-center rounded-lg border border-slate-200 overflow-hidden text-xs font-bold"
          role="group"
          aria-label="لغة الشروط / Terms language"
        >
          <span className="px-2 text-slate-400 flex items-center">
            <Languages className="w-3.5 h-3.5" />
          </span>
          <button
            type="button"
            onClick={() => setLang("ar")}
            className={`px-3 py-1.5 cursor-pointer ${lang === "ar" ? "bg-[#1B8354] text-white" : "bg-white text-slate-600 hover:text-[#1B8354]"}`}
          >
            العربية
          </button>
          <button
            type="button"
            onClick={() => setLang("en")}
            className={`px-3 py-1.5 cursor-pointer ${lang === "en" ? "bg-[#1B8354] text-white" : "bg-white text-slate-600 hover:text-[#1B8354]"}`}
          >
            English
          </button>
        </div>
      </div>

      {active.length > 0 && (
        <ol className="space-y-3" dir={lang === "ar" ? "rtl" : "ltr"}>
          {active.map((term, idx) => {
            const wanted = lang === "ar" ? term.descriptionAr : term.descriptionEn;
            const fallback = lang === "ar" ? term.descriptionEn : term.descriptionAr;
            const text = wanted?.trim() ? wanted : fallback;
            const untranslated = !wanted?.trim() && Boolean(fallback?.trim());
            return (
              <li
                key={idx}
                className="flex items-start gap-3.5 p-4 rounded-lg border border-slate-200 bg-white"
              >
                <span className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-[#E6F4EC] text-[#1B8354] border border-emerald-200">
                  {idx + 1}
                </span>
                <div className="flex-1 space-y-1" dir={untranslated ? (lang === "ar" ? "ltr" : "rtl") : undefined}>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">{text}</p>
                  {untranslated && (
                    <p className="text-[11px] text-amber-700 font-semibold">
                      {lang === "en"
                        ? "No English translation is available for this term; shown in Arabic as configured."
                        : "لا توجد ترجمة عربية لهذا البند؛ يظهر بالإنجليزية كما هو معد."}
                    </p>
                  )}
                  {term.link && (
                    <a
                      href={term.link}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#1B8354] font-semibold hover:underline"
                    >
                      {lang === "ar" ? "رابط البند" : "Term link"}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {termsFile && (
        <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg border border-emerald-200 bg-[#F0F7F4]">
          <FileText className="w-6 h-6 text-[#1B8354] shrink-0" />
          <div className="flex-1 min-w-[180px]">
            <div className="text-sm font-bold text-slate-900">
              {lang === "ar" ? "ملف الشروط والأحكام" : "Terms and Conditions file"}
            </div>
            <div className="text-xs text-slate-500" dir="ltr">
              {termsFile.fileName} · PDF · {sizeKb} KB
            </div>
          </div>
          <a
            href={fileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B8354] text-white text-xs font-bold hover:bg-[#146C43]"
          >
            <Eye className="w-4 h-4" />
            {lang === "ar" ? "عرض الملف" : "View file"}
          </a>
          <a
            href={`${fileUrl}?download=1`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#1B8354] text-[#1B8354] text-xs font-bold hover:bg-[#E6F4EC]"
          >
            <Download className="w-4 h-4" />
            {lang === "ar" ? "تنزيل الملف" : "Download"}
          </a>
        </div>
      )}

      {active.length === 0 && !termsFile && (
        <p className="text-slate-500 text-sm">
          {lang === "ar"
            ? "لا توجد شروط معدة لهذه الخدمة."
            : "No terms are configured for this service."}
        </p>
      )}
    </div>
  );
}
