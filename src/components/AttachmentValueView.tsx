"use client";
import React from "react";
import { Download, Eye } from "lucide-react";
import { attachmentDisplayName, attachmentIdOf } from "@/lib/attachments";

export type AttachmentAccess = "EMPLOYEE" | "APPLICANT" | "BOTH" | "NONE";
export function attachmentAllowed(access: AttachmentAccess | undefined, viewer: "admin" | "beneficiary"): boolean {
  const a = access || "BOTH";
  if (a === "BOTH") return true;
  if (a === "NONE") return false;
  return viewer === "admin" ? a === "EMPLOYEE" : a === "APPLICANT";
}

// عرض مرفق في بيانات الطلب: عرض وتحميل فعليان لمن له الإتاحة،
// والمرفق القديم باسم فقط بلا أزرار وهمية مع توضيح استبداله برفع فعلي.
export function AttachmentValueView({ value, access, viewer = "admin" }: { value: unknown; access?: AttachmentAccess; viewer?: "admin" | "beneficiary" }) {
  const id = attachmentIdOf(value);
  const name = attachmentDisplayName(value);
  if (!name) return <span>—</span>;
  if (!id) {
    return (
      <span>
        {name}{" "}
        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
          اسم ملف فقط — قبل الرفع الفعلي، لا محتوى للعرض أو التحميل؛ يُستبدل برفع فعلي عند تعديل الطلب
        </span>
      </span>
    );
  }
  if (!attachmentAllowed(access, viewer)) {
    return <span>{name} <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">العرض والتحميل غير متاحين لك بإعداد الحقل</span></span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span>{name}</span>
      <a href={`/api/attachments/${id}?view=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F0F7F4] border border-emerald-200 text-[#146C43] text-[11px] font-bold hover:underline">
        <Eye className="w-3.5 h-3.5" /> عرض المرفق
      </a>
      <a href={`/api/attachments/${id}`} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 text-[11px] font-bold hover:underline">
        <Download className="w-3.5 h-3.5" /> تحميل المرفق
      </a>
    </span>
  );
}
