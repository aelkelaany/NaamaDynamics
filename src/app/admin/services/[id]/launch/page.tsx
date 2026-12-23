"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Rocket, Eye, FlaskConical, AlertTriangle } from "lucide-react";
import type { ParsedService } from "@/lib/types";
import {
  EMPTY_QUALITY,
  QUALITY_ITEMS,
  evaluateLaunchChecklist,
  launchBlockers,
  type QualityChecklist,
} from "@/lib/launch-checklist";
import { ENVIRONMENT_BADGE, ENVIRONMENT_LABELS } from "@/lib/environments";
import {
  checkBilingualCompleteness,
  mergeBilingualBlockers,
} from "@/lib/bilingual-check";

// شاشة إطلاق الخدمة: التحقق من اكتمال بيانات البطاقة وإجراءات الجودة قبل الإطلاق.
export default function ServiceLaunchPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [service, setService] = useState<ParsedService | null>(null);
  const [quality, setQuality] = useState<QualityChecklist>(EMPTY_QUALITY);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/services/${params.id}`)
      .then((r) => r.json())
      .then((s: ParsedService) => {
        setService(s);
        if (s.qualityChecklist) setQuality({ ...EMPTY_QUALITY, ...s.qualityChecklist });
      });
  }, [params.id]);

  const checklist = useMemo(
    () => (service ? evaluateLaunchChecklist(service) : []),
    [service]
  );
  const bilingual = useMemo(
    () => (service ? checkBilingualCompleteness(service) : null),
    [service]
  );
  const blockers = useMemo(
    () =>
      service && bilingual
        ? mergeBilingualBlockers(launchBlockers(service, quality), bilingual)
        : [],
    [service, quality, bilingual]
  );

  async function moveEnvironment(to: "QUALITY" | "TEST") {
    const reason = to === "TEST" ? window.prompt("سبب إرجاع الخدمة إلى البيئة التجريبية:") || "" : "";
    if (to === "TEST" && !reason.trim()) return;
    setBusy(true); setNotice(null);
    try {
      const res = await fetch(`/api/services/${params.id}/environment`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, reason }),
      });
      const data = await res.json();
      if (!res.ok) { setNotice(data.error); return; }
      setService(data.service);
      setNotice(to === "QUALITY" ? "نُقلت الخدمة إلى بيئة الجودة للتحقق وإجراءات الجودة." : "أُرجعت الخدمة إلى البيئة التجريبية.");
    } finally { setBusy(false); }
  }

  async function post(launch: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/services/${params.id}/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qualityChecklist: quality, launch }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error + (data.blockers ? `: ${data.blockers.join("، ")}` : ""));
        return;
      }
      setService(data.service);
      setNotice(
        (launch ? "أُطلقت الخدمة وأصبحت تظهر في دليل الخدمات." : "حُفظت إجراءات الجودة.") +
          (data.warnings?.length ? ` ${data.warnings.join(" ")}` : "")
      );
      if (launch) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!service) return <div className="p-10 text-sm text-slate-500">جاري التحميل...</div>;

  return (
    <div className="space-y-5 text-xs max-w-[1100px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-extrabold text-slate-800 flex items-center gap-2">
          <Rocket className="w-5 h-5 text-[#1B8354]" />
          إطلاق الخدمة: {service.name}
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              service.status === "PUBLISHED" ? "bg-[#1B8354] text-white" : "bg-amber-100 text-amber-800"
            }`}
          >
            {service.status === "PUBLISHED" ? "مطلقة" : "مسودة — غير مطلقة"}
          </span>
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ENVIRONMENT_BADGE[service.environment || "TEST"]}`}>
            {ENVIRONMENT_LABELS[service.environment || "TEST"]}
          </span>
        </h1>
        <div className="flex gap-2">
          <Link href={`/services/${service.id}`} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#1B8354] text-[#146C43] font-bold">
            <Eye className="w-4 h-4" /> استعراض البطاقة
          </Link>
          <Link href={`/services/${service.id}/apply`} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 font-bold">
            <FlaskConical className="w-4 h-4" /> تجربة الخدمة
          </Link>
          <Link href={`/admin/services/${service.id}`} className="px-3 py-2 rounded-lg bg-[#182A36] text-white font-bold">
            إعداد الخدمة
          </Link>
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-[#F0F7F4] border border-emerald-200 text-sm font-bold text-[#146C43]">{notice}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-base font-bold text-[#1B8354]">اكتمال بيانات البطاقة</h2>
          {checklist.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100">
              <span className="flex items-center gap-2 font-semibold text-slate-800">
                {item.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1B8354]" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-500" />
                )}
                {item.label}
                {!item.required && <span className="text-slate-400">(اختياري)</span>}
              </span>
              {!item.ok && (
                <Link
                  href={`/admin/services/${service.id}?tab=${item.tab}`}
                  className="text-[#146C43] font-bold hover:underline"
                  title={item.hint}
                >
                  استكمال ←
                </Link>
              )}
            </div>
          ))}
        </div>

        {bilingual && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-bold text-[#1B8354] flex flex-wrap items-center gap-2">
              تقرير اكتمال ثنائي اللغة
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  bilingual.isBilingual
                    ? "bg-indigo-100 text-indigo-800"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {bilingual.isBilingual
                  ? "ثنائية اللغة — الإنجليزية إلزامية وتمنع الإطلاق عند نقصها"
                  : bilingual.mode === "ARABIC_ONLY"
                    ? "عربية فقط — نقص الإنجليزية تنبيه فقط"
                    : "لغة الخدمة غير محددة كثنائية — نقص الإنجليزية تنبيه فقط"}
              </span>
            </h2>
            <p className="text-slate-600">
              لغة الخدمة: {bilingual.serviceLanguage || "غير محددة"} — فُحص {bilingual.checkedCount} بندًا له مقابل إنجليزي في البنية.
            </p>
            {bilingual.complete ? (
              <p className="flex items-center gap-2 font-semibold text-slate-800">
                <CheckCircle2 className="w-4 h-4 text-[#1B8354]" />
                الترجمة الإنجليزية مكتملة في كل البنود المفحوصة.
              </p>
            ) : (
              bilingual.missing.map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100">
                  <span className="flex items-start gap-2 font-semibold text-slate-800">
                    {bilingual.isBilingual ? (
                      <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-500" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                    )}
                    <span>
                      {item.label}
                      <span className="block text-[11px] font-normal text-slate-400">{item.location}</span>
                    </span>
                  </span>
                  <Link
                    href={`/admin/services/${service.id}?tab=${item.category === "formFields" || item.category === "formOptions" ? "form" : "card"}`}
                    className="text-[#146C43] font-bold hover:underline shrink-0"
                  >
                    استكمال ←
                  </Link>
                </div>
              ))
            )}
            {bilingual.warnings.map((warning) => (
              <p key={warning} className="p-3 rounded-lg bg-amber-50 border border-amber-200 font-semibold text-amber-800">
                {warning}
              </p>
            ))}
            <div className="pt-1 space-y-1">
              {bilingual.limits.map((limit) => (
                <p key={limit} className="text-[11px] text-slate-400">حد بنية: {limit}</p>
              ))}
            </div>
          </div>
        )}
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-bold text-[#1B8354]">إجراءات الجودة</h2>
            {QUALITY_ITEMS.map((q) => (
              <label key={q.key} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(quality[q.key])}
                  onChange={(e) => setQuality((prev) => ({ ...prev, [q.key]: e.target.checked }))}
                  className="w-4 h-4 accent-[#1B8354]"
                />
                <span className="font-semibold text-slate-800">{q.label}</span>
              </label>
            ))}
            <button
              onClick={() => post(false)}
              disabled={busy}
              className="px-4 py-2.5 rounded-lg border border-slate-300 font-bold disabled:opacity-50"
            >
              حفظ إجراءات الجودة
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-bold text-[#1B8354]">بيئة الخدمة</h2>
            <p className="text-slate-600">الدورة: البيئة التجريبية (تصميم وتجربة، كل شيء يعمل بمحاكاة خارجية) ← بيئة الجودة (تحقق وإجراءات جودة) ← الإطلاق.</p>
            <div className="flex flex-wrap gap-2">
              {service.environment === "TEST" && (
                <button onClick={() => moveEnvironment("QUALITY")} disabled={busy} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-50">
                  نقل إلى بيئة الجودة
                </button>
              )}
              {service.environment === "QUALITY" && (
                <button onClick={() => moveEnvironment("TEST")} disabled={busy} className="px-4 py-2.5 rounded-lg border border-amber-400 text-amber-800 font-bold disabled:opacity-50">
                  إرجاع للتجريبية بسبب
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-bold text-[#1B8354]">الإطلاق</h2>
            {service.status === "PUBLISHED" ? (
              <p className="font-semibold text-slate-700">
                الخدمة مطلقة وتظهر في دليل الخدمات
                {service.launchedAt ? ` منذ ${new Date(service.launchedAt).toLocaleString("ar-SA")}` : ""}.
              </p>
            ) : service.environment !== "QUALITY" ? (
              <p className="text-slate-600">لا إطلاق إلا من بيئة الجودة: انقل الخدمة إليها أولًا ثم أكمل بنود الجودة.</p>
            ) : blockers.length > 0 ? (
              <p className="text-slate-600">
                يتبقى {blockers.length} بندًا قبل الإطلاق: {blockers.join("، ")}
              </p>
            ) : (
              <p className="text-slate-600">اكتملت بيانات البطاقة وإجراءات الجودة، الخدمة جاهزة للإطلاق.</p>
            )}
            {bilingual && !bilingual.isBilingual && bilingual.missing.length > 0 && service.status !== "PUBLISHED" && (
              <p className="p-3 rounded-lg bg-amber-50 border border-amber-200 font-semibold text-amber-800">
                تنبيه ثنائي اللغة: يوجد {bilingual.missing.length} بندًا ناقص الترجمة الإنجليزية، ولن يمنع الإطلاق لأن لغة الخدمة ليست ثنائية. التفاصيل في تقرير اكتمال ثنائي اللغة.
              </p>
            )}
            <button
              onClick={() => post(true)}
              disabled={busy || blockers.length > 0 || service.status === "PUBLISHED" || service.environment !== "QUALITY"}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white font-bold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Rocket className="w-4 h-4" /> إطلاق الخدمة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
