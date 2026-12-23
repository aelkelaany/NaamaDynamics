"use client";

// معاينة كمستفيد قبل الحفظ (2026-12-23): تعرض البطاقة ورحلة التقديم
// بالتعديلات غير المحفوظة نفسها، بلا أي كتابة في قاعدة البيانات.
import { useState } from "react";
import { X, Eye } from "lucide-react";
import type { FormStep, ServiceFaqItem, ServiceStepItem, ServiceTermItem, ServiceAttachmentItem } from "@/lib/types";

export interface ServicePreviewDraft {
  name: string; code: string; description: string; overview: string;
  processingMechanism: string; fees: string; responseTime: string;
  serviceLanguage: string; tags: string[];
  terms: ServiceTermItem[]; serviceSteps: ServiceStepItem[];
  attachments: ServiceAttachmentItem[]; faqs: ServiceFaqItem[];
  formSchema: FormStep[];
}

export function ServicePreviewModal({ draft, onClose }: { draft: ServicePreviewDraft; onClose: () => void }) {
  const [tab, setTab] = useState<"card" | "journey">("card");
  const [stepIdx, setStepIdx] = useState(0);
  const steps = draft.formSchema || [];
  const step = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4" dir="rtl">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-emerald-700" />
            <h3 className="font-bold text-slate-900">معاينة كمستفيد</h3>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">معاينة غير محفوظة</span>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="إغلاق المعاينة">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex gap-2 px-5 pt-3">
          {([["card", "بطاقة الخدمة"], ["journey", "رحلة التقديم"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`rounded-full px-4 py-1.5 text-sm font-bold ${tab === k ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="px-5 py-4">
          {tab === "card" ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-500">الرئيسية › دليل الخدمات الإلكترونية › {draft.name || "—"}</p>
                <h2 className="mt-1 text-2xl font-extrabold text-slate-900">{draft.name || "اسم الخدمة"}</h2>
                <div className="mt-2 flex flex-wrap gap-1">
                  {draft.tags.map((t) => <span key={t} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{t}</span>)}
                </div>
                <p className="mt-2 text-sm text-slate-700">{draft.description}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">رسوم الخدمة</p><p className="font-bold">{draft.fees || "—"}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">مدة التجاوب</p><p className="font-bold">{draft.responseTime || "—"}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">لغة الخدمة</p><p className="font-bold">{draft.serviceLanguage || "—"}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">كود الخدمة</p><p className="font-bold">{draft.code}</p></div>
              </div>
              {draft.overview && <section><h4 className="font-bold text-slate-900">نظرة عامة</h4><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{draft.overview}</p></section>}
              {draft.processingMechanism && <section><h4 className="font-bold text-slate-900">آلية المعالجة</h4><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{draft.processingMechanism}</p></section>}
              {draft.serviceSteps.length > 0 && (
                <section><h4 className="font-bold text-slate-900">الخطوات</h4>
                  <ol className="mt-1 list-decimal space-y-1 ps-5 text-sm text-slate-700">
                    {draft.serviceSteps.filter((s) => s.isActive).map((s, i) => <li key={i}>{s.descriptionAr}</li>)}
                  </ol></section>
              )}
              {draft.terms.length > 0 && (
                <section><h4 className="font-bold text-slate-900">الشروط</h4>
                  <ol className="mt-1 list-decimal space-y-1 ps-5 text-sm text-slate-700">
                    {draft.terms.filter((t) => t.isActive).map((t, i) => <li key={i}>{t.descriptionAr}</li>)}
                  </ol></section>
              )}
              {draft.attachments.length > 0 && (
                <section><h4 className="font-bold text-slate-900">المستندات المطلوبة</h4>
                  <ul className="mt-1 space-y-1 text-sm text-slate-700">
                    {draft.attachments.filter((a) => a.isActive).map((a, i) => (
                      <li key={i}>{a.descriptionAr} <span className="text-xs text-slate-500">({a.isRequired ? "إلزامي" : "اختياري"})</span></li>
                    ))}
                  </ul></section>
              )}
              {draft.faqs.length > 0 && (
                <section><h4 className="font-bold text-slate-900">الأسئلة الشائعة</h4>
                  {draft.faqs.filter((f) => f.isActive).map((f, i) => (
                    <div key={i} className="mt-2"><p className="text-sm font-bold text-slate-800">{f.questionAr}</p>
                    <p className="text-sm text-slate-700">{f.answerAr}</p></div>
                  ))}</section>
              )}
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap gap-1">
                {steps.map((s, i) => (
                  <button key={s.id || i} onClick={() => setStepIdx(i)}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${i === stepIdx ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"}`}>
                    {i + 1}. {s.title}
                  </button>
                ))}
              </div>
              {step ? (
                <div className="mt-4 space-y-4">
                  <h4 className="font-bold text-slate-900">{step.title}</h4>
                  {(step.sections || []).map((sec) => (
                    <fieldset key={sec.id} className="rounded-xl border border-slate-200 p-3">
                      <legend className="px-1 text-sm font-bold text-slate-800">{sec.title}</legend>
                      <div className="grid gap-3 md:grid-cols-2">
                        {(sec.fields || []).map((f) => (
                          <label key={f.id || f.key} className="block text-sm">
                            <span className="font-semibold text-slate-700">{f.label}{f.required ? " *" : ""}</span>
                            <input disabled placeholder={f.placeholder || ""} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm" />
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  <div className="flex justify-between">
                    <button disabled={stepIdx === 0} onClick={() => setStepIdx(stepIdx - 1)} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold disabled:opacity-40">السابق</button>
                    <button disabled={stepIdx >= steps.length - 1} onClick={() => setStepIdx(stepIdx + 1)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">التالي</button>
                  </div>
                </div>
              ) : <p className="text-sm text-slate-500">لا خطوات نموذج بعد.</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
