"use client";
import React from "react";
import {
  normalizeLetterTemplate,
  renderLetterBody,
  unknownLetterVariables,
  type LetterTemplateSettings,
} from "@/lib/letter-template";
export interface LetterData {
  letterNumber?: string | null; letterDate?: string | null; qrDataUrl?: string;
  addresseeTitle?: string; fundingEntity?: string; coopName?: string;
  registrationNumber?: string; crNumber?: string; requestNumber?: string; requestDate?: string;
  projectName?: string; projectLocation?: string; licenseNumber?: string; licenseDate?: string;
  recommendation?: string; serviceName?: string;
  approverName?: string; preview?: boolean;
  template?: LetterTemplateSettings;
}
export default function EndorsementLetter({ d }: { d: LetterData }) {
  const t = normalizeLetterTemplate(d.template);
  const gen = "يُولَّد عند الاعتماد";
  const values: Record<string, string | undefined> = {
    projectName: d.projectName || "اسم المشروع",
    projectLocation: d.projectLocation || "موقع المشروع",
    licenseNumber: d.licenseNumber || "—",
    licenseDate: d.licenseDate || "—",
    addresseeTitle: d.addresseeTitle || "المسمى الوظيفي للمخاطب",
    recommendation: d.recommendation || "—",
    coopName: d.coopName || "اسم التعاونية",
    registrationNumber: d.registrationNumber || "—",
    crNumber: d.crNumber || "—",
    fundingEntity: d.fundingEntity || "—",
    requestNumber: d.requestNumber || "—",
    requestDate: d.requestDate || "—",
    letterNumber: d.preview ? gen : d.letterNumber || "—",
    letterDate: d.preview ? gen : d.letterDate || "—",
    serviceName: d.serviceName || "—",
  };
  const unknown = unknownLetterVariables(t.body);
  const paragraphs = renderLetterBody(t.body, values).split(/\n+/).filter((p) => p.trim());
  return (
    <div dir="rtl" className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 text-sm leading-8 text-slate-900">
      <div className="flex items-start justify-between gap-4 border-b-2 border-[#1B8354] pb-4">
        <div>
          <div className="font-extrabold text-[#146C43]">المملكة العربية السعودية</div>
          <div className="font-bold">{t.headerOrg}</div>
          <div className="text-xs text-slate-500">{d.preview ? `معاينة ${t.title}` : t.showCertText ? `${t.title} — مصدق رقميًا` : t.title}</div>
        </div>
        {t.showQr && (
          <div className="text-center shrink-0">
            {d.preview || !d.qrDataUrl ? <div className="text-[11px] text-slate-500 border border-dashed rounded-lg px-3 py-4">{gen}</div>
              : <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={d.qrDataUrl} alt="رمز الاستجابة السريعة" className="w-20 h-20" /><div className="text-[10px]">امسح للتحقق</div></>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-1 text-xs">
        <span>رقم الخطاب: <b dir="ltr">{d.preview ? gen : d.letterNumber || "—"}</b></span>
        <span>تاريخ الخطاب: <b>{d.preview ? gen : d.letterDate || "—"}</b></span>
        {!d.preview && t.showCertText && <span className="font-bold text-[#146C43]">مصدق رقميًا</span>}
      </div>
      <p className="font-bold">إلى: {d.addresseeTitle || "المسمى الوظيفي للمخاطب"}{d.fundingEntity ? ` — ${d.fundingEntity}` : ""}</p>
      <p>السلام عليكم ورحمة الله وبركاته،</p>
      {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      {d.preview && unknown.length > 0 && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          تنبيه: متغيرات غير معروفة في متن القالب تظهر كما هي: {unknown.map((u) => `{{${u}}}`).join("، ")}
        </p>
      )}
      <p>وتفضلوا بقبول فائق الاحترام والتقدير.</p>
      <div className="flex items-end justify-between pt-4">
        <div>
          <div className="font-bold">{t.signerTitle}</div>
          <div>{d.preview ? "يُضاف الاعتماد الإلكتروني عند الاعتماد" : d.approverName || ""}</div>
        </div>
        {t.showSeal && (
          <div className="text-center">
            {d.preview ? <div className="text-[11px] text-slate-500 border border-dashed rounded-full px-4 py-5">يُختم بشعار الوزارة عند الاعتماد</div>
              : <div className="border-2 border-[#1B8354] text-[#146C43] rounded-full px-4 py-5 font-extrabold text-xs rotate-[-6deg]">ختم الوزارة<br/>مصدق رقميًا</div>}
          </div>
        )}
      </div>
      {t.showCertText && (
        <p className="text-[11px] text-slate-500 border-t pt-3">{t.certText}</p>
      )}
    </div>
  );
}
