"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlusCircle, Edit3, ExternalLink, Trash2, Layers, GitBranch, Search, Download, Upload, FileJson, Copy, Bookmark, BookmarkX, LayoutTemplate, Rocket } from "lucide-react";
import type { ParsedService } from "@/lib/types";
import { ALL_BENEFICIARY_TYPES, BENEFICIARY_LABELS } from "@/lib/types";
import { ENVIRONMENT_BADGE } from "@/lib/environments";
import { SERVICE_TYPE_OPTIONS } from "@/lib/service-search";

interface ImportSummary {
  index: number;
  code: string;
  effectiveCode: string;
  name: string;
  duplicateOf: string | null;
  formSteps: number;
  workflowCode: string;
  errors: { field: string; message: string }[];
  warnings: string[];
}

const EMPTY_FILTERS = {
  q: "", classification: "", serviceType: "", publishFrom: "", publishTo: "",
  systemId: "", beneficiary: "", sector: "", parentServiceId: "",
};

export default function AdminServicesListPage() {
  const [services, setServices] = useState<ParsedService[]>([]);
  const [allServices, setAllServices] = useState<ParsedService[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [message, setMessage] = useState("");
  const [importPayload, setImportPayload] = useState<unknown>(null);
  const [importSummaries, setImportSummaries] = useState<ImportSummary[] | null>(null);
  const [codeOverrides, setCodeOverrides] = useState<Record<string, string>>({});
  const [cloneTarget, setCloneTarget] = useState<ParsedService | null>(null);
  const [cloneFromTemplate, setCloneFromTemplate] = useState(false);
  const [cloneCode, setCloneCode] = useState("");
  const [cloneName, setCloneName] = useState("");
  const [cloneAsTemplate, setCloneAsTemplate] = useState(false);
  const [cloneBusy, setCloneBusy] = useState(false);
  const [cloneError, setCloneError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (f = EMPTY_FILTERS) => {
    setLoading(true);
    const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    const res = await fetch(`/api/services?${params}`);
    const data = await res.json().catch(() => []);
    if (Array.isArray(data)) setServices(data);
    else setMessage(data.error || "تعذر البحث.");
    setLoading(false);
  }, []);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/services");
      const data = await res.json().catch(() => []);
      if (Array.isArray(data)) { setServices(data); setAllServices(data); }
      setLoading(false);
    })();
  }, []);

  const facets = useMemo(() => ({
    classifications: [...new Set(allServices.map((s) => s.classification).filter(Boolean))] as string[],
    sectors: [...new Set(allServices.map((s) => s.sectorName).filter(Boolean))] as string[],
    systems: [...new Map(allServices.filter((s) => s.system).map((s) => [s.system!.id, s.system!])).values()],
  }), [allServices]);

  const filterParams = () =>
    new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();

  const download = async (url: string) => {
    setMessage("");
    const res = await fetch(url);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMessage(data.error || "تعذر التصدير.");
      return;
    }
    const blob = await res.blob();
    const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] || "services";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const refreshAll = async () => {
    const res = await fetch("/api/services");
    const data = await res.json().catch(() => []);
    if (Array.isArray(data)) setAllServices(data);
    load(filters);
  };

  const openClone = (s: ParsedService, fromTemplate: boolean) => {
    setCloneTarget(s);
    setCloneFromTemplate(fromTemplate);
    setCloneCode(`${s.code}-COPY`);
    setCloneName(fromTemplate ? "" : `${s.name} (نسخة)`);
    setCloneAsTemplate(false);
    setCloneError("");
  };

  const submitClone = async () => {
    if (!cloneTarget) return;
    setCloneBusy(true);
    setCloneError("");
    const res = await fetch(`/api/services/${cloneTarget.id}/clone`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: cloneCode.trim(), name: cloneName.trim(), asTemplate: cloneAsTemplate }),
    });
    const data = await res.json().catch(() => ({}));
    setCloneBusy(false);
    if (!res.ok) { setCloneError(data.error || "تعذر النسخ."); return; }
    setCloneTarget(null);
    setMessage(`أُنشئت «${data.service?.name}» (${data.service?.code}) مسودة في البيئة التجريبية${data.service?.isTemplate ? " كقالب لا يظهر للمستفيدين" : ""}. ${data.warning || ""}`);
    refreshAll();
  };

  const toggleTemplate = async (s: ParsedService) => {
    const next = !s.isTemplate;
    if (!confirm(next
      ? `حفظ «${s.name}» كقالب؟ لن تظهر للمستفيدين في الدليل ولا في صفحة العرض العامة.`
      : `إلغاء قالب «${s.name}»؟ ستعود للظهور بحسب حالتها وبيئتها.`)) return;
    const res = await fetch(`/api/services/${s.id}/template`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isTemplate: next }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMessage(data.error || "تعذر تحديث حالة القالب."); return; }
    setMessage(data.warning || `أُلغي قالب «${s.name}».`);
    refreshAll();
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`حذف الخدمة "${name}"؟`)) return;
    await fetch(`/api/services/${id}`, { method: "DELETE" });
    load(filters);
  };

  const onImportFile = async (file: File) => {
    setMessage("");
    setImportSummaries(null);
    if (!file.name.toLowerCase().endsWith(".json")) { setMessage("الملف المرفوع يجب أن يكون JSON."); return; }
    if (file.size > 25 * 1024 * 1024) { setMessage("الحد الأقصى لحجم الملف 25 ميجابايت."); return; }
    let payload: unknown;
    try { payload = JSON.parse(await file.text()); }
    catch { setMessage("الملف ليس JSON صالحًا."); return; }
    setImportPayload(payload);
    const res = await fetch("/api/services/import", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "preview", payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMessage(data.error || "تعذرت معاينة الملف."); return; }
    setImportSummaries(data.services);
  };

  const commitImport = async () => {
    const res = await fetch("/api/services/import", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "commit", payload: importPayload, codeOverrides }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.results) {
      const ok = data.results.filter((r: { ok: boolean }) => r.ok).length;
      const failed = data.results.filter((r: { ok: boolean }) => !r.ok);
      setMessage(`استُوردت ${ok} خدمة مسودة في البيئة التجريبية.${failed.length ? ` وتعذر استيراد ${failed.length}: ${failed.flatMap((r: { errors: { message: string }[] }) => r.errors.map((e) => e.message)).join(" ")}` : ""}`);
      if (ok) { setImportSummaries(null); load(filters); }
    } else setMessage(data.error || "تعذر الاستيراد.");
  };

  const selectCls = "w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold";
  const labelCls = "block mb-1 font-bold text-slate-600";

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-extrabold text-slate-800 flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#1B8354]" />
          إدارة الخدمات والنماذج الديناميكية ({services.length})
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => download(`/api/services/export?format=xlsx&mode=detailed&${filterParams()}`)} className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#1B8354] text-[#1B8354] font-bold cursor-pointer">
            <Download className="w-4 h-4" /> تصدير اكسيل تفصيلي
          </button>
          <button onClick={() => download(`/api/services/export?format=xlsx&mode=summary&${filterParams()}`)} className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#1B8354] text-[#1B8354] font-bold cursor-pointer">
            <Download className="w-4 h-4" /> تصدير اكسيل مختصر
          </button>
          <button onClick={() => download(`/api/services/export?format=json&${filterParams()}`)} className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#1B8354] text-[#1B8354] font-bold cursor-pointer">
            <FileJson className="w-4 h-4" /> تصدير JSON
          </button>
          <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#182A36] text-[#182A36] font-bold cursor-pointer">
            <Upload className="w-4 h-4" /> إضافة خدمة من ملف
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportFile(f); e.target.value = ""; }} />
          <Link href="/admin/services/new" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white font-bold">
            <PlusCircle className="w-4 h-4" /> إنشاء خدمة ديناميكية جديدة
          </Link>
        </div>
      </div>

      {message && <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 font-semibold">{message}</div>}

      {/* فلاتر بحث الوثيقة التسعة */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <div className="col-span-2">
            <label className={labelCls}>صندوق البحث</label>
            <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              placeholder="ابحث في كل حقول الجدول..." className={selectCls} />
          </div>
          <div>
            <label className={labelCls}>التصنيف</label>
            <select value={filters.classification} onChange={(e) => setFilters({ ...filters, classification: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {facets.classifications.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>نوع الخدمات</label>
            <select value={filters.serviceType} onChange={(e) => setFilters({ ...filters, serviceType: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {SERVICE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>تاريخ بداية النشر</label>
            <input type="date" value={filters.publishFrom} onChange={(e) => setFilters({ ...filters, publishFrom: e.target.value })} className={selectCls} />
          </div>
          <div>
            <label className={labelCls}>تاريخ نهاية النشر</label>
            <input type="date" value={filters.publishTo} onChange={(e) => setFilters({ ...filters, publishTo: e.target.value })} className={selectCls} />
          </div>
          <div>
            <label className={labelCls}>النظام المالك للخدمة</label>
            <select value={filters.systemId} onChange={(e) => setFilters({ ...filters, systemId: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {facets.systems.map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>المستفيدين من الخدمة</label>
            <select value={filters.beneficiary} onChange={(e) => setFilters({ ...filters, beneficiary: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {ALL_BENEFICIARY_TYPES.map((b) => <option key={b} value={b}>{BENEFICIARY_LABELS[b]}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>القطاع</label>
            <select value={filters.sector} onChange={(e) => setFilters({ ...filters, sector: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {facets.sectors.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>الخدمة الرئيسية</label>
            <select value={filters.parentServiceId} onChange={(e) => setFilters({ ...filters, parentServiceId: e.target.value })} className={selectCls}>
              <option value="">– عرض الكل –</option>
              {allServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
        <div className="flex items-center gap-2 mt-3">
          <button onClick={() => load(filters)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B8354] text-white font-bold cursor-pointer">
            <Search className="w-4 h-4" /> بحث
          </button>
          <button onClick={() => { setFilters(EMPTY_FILTERS); load(EMPTY_FILTERS); }} className="px-4 py-2 rounded-lg border border-slate-300 font-bold cursor-pointer">
            عرض الكل
          </button>
          <span className="text-slate-500 font-semibold">عدد النتائج: {services.length}</span>
        </div>
      </div>

      {importSummaries && (
        <div className="bg-white rounded-xl border border-[#1B8354]/40 p-4 space-y-3">
          <h2 className="font-extrabold text-slate-800">معاينة الاستيراد — ستُحفظ مسودة في البيئة التجريبية</h2>
          {importSummaries.map((s) => (
            <div key={s.index} className="border border-slate-200 rounded-lg p-3 space-y-1">
              <div className="font-bold text-slate-900">{s.name || "(بدون اسم)"} <span className="text-slate-400 font-mono">{s.effectiveCode}</span></div>
              <div className="text-slate-500">خطوات النموذج: {s.formSteps} • المسار: {s.workflowCode || "لا يوجد"}</div>
              {s.errors.map((e, i) => <div key={i} className="text-rose-600 font-semibold">خطأ في {e.field}: {e.message}</div>)}
              {s.warnings.map((w, i) => <div key={i} className="text-amber-700">{w}</div>)}
              {s.duplicateOf && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-rose-600 font-semibold">الكود مستخدم أصلًا لخدمة «{s.duplicateOf}». أدخل كودًا جديدًا صراحة:</span>
                  <input value={codeOverrides[String(s.index)] || ""} placeholder="كود جديد"
                    onChange={(e) => setCodeOverrides({ ...codeOverrides, [String(s.index)]: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono" />
                </div>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button onClick={commitImport} className="px-4 py-2 rounded-lg bg-[#1B8354] text-white font-bold cursor-pointer">تأكيد الاستيراد</button>
            <button onClick={() => setImportSummaries(null)} className="px-4 py-2 rounded-lg border border-slate-300 font-bold cursor-pointer">إلغاء</button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1275px] table-fixed text-right text-sm">
            <colgroup>
              <col className="w-[190px]" /><col className="w-[160px]" /><col className="w-[80px]" />
              <col className="w-[110px]" /><col className="w-[105px]" /><col className="w-[155px]" />
              <col className="w-[105px]" /><col className="w-[115px]" /><col className="w-[255px]" />
            </colgroup>
            <thead className="bg-[#F4F6F5] border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3.5 px-4 font-bold">اسم الخدمة والرمز</th>
                <th className="py-3.5 px-4 font-bold">الاسم انجليزي</th>
                <th className="py-3.5 px-4 font-bold">القطاع</th>
                <th className="py-3.5 px-4 font-bold">التصنيف</th>
                <th className="py-3.5 px-4 font-bold">النظام / المجموعة</th>
                <th className="py-3.5 px-4 font-bold">مسار العمل</th>
                <th className="py-3.5 px-4 font-bold">المستفيدون</th>
                <th className="py-3.5 px-2 font-bold">الحالة</th>
                <th className="py-3.5 px-2 font-bold text-left">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="py-10 text-center text-slate-400">جاري التحميل...</td></tr>
              ) : services.length === 0 ? (
                <tr><td colSpan={9} className="py-10 text-center text-slate-400">لا نتائج مطابقة للفلاتر.</td></tr>
              ) : (
                services.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 text-sm">
                        {s.name}
                        {s.isTemplate && (
                          <span className="mr-2 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-300">قالب</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">{s.code} • v{s.version}</div>
                    </td>
                    <td className="py-3.5 px-4">{s.nameEn || <span className="text-slate-400">غير محدد</span>}</td>
                    <td className="py-3.5 px-4">{s.sectorName || <span className="text-slate-400">غير محدد</span>}</td>
                    <td className="py-3.5 px-4">{s.classification || <span className="text-slate-400">غير محدد</span>}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#1B8354] font-bold">{s.system?.nameAr || "عام"}</span>
                      {s.subGroup && <div className="text-[11px] text-slate-500 mt-0.5">{s.subGroup.nameAr}</div>}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                        <GitBranch className="w-3.5 h-3.5 text-[#1B8354]" />
                        {s.workflow?.nameAr || `${s.workflowSteps.length} خطوات مخصصة`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">{s.beneficiaryTypes.map((b) => BENEFICIARY_LABELS[b]).join("، ")}</td>
                    <td className="py-3.5 px-2">
                      {s.status === "PUBLISHED" ? (
                        <span className="inline-block whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1B8354] text-white">مطلقة • إنتاج</span>
                      ) : (
                        <span className={`inline-block whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold border ${ENVIRONMENT_BADGE[s.environment || "TEST"]}`}>
                          مسودة • {s.environment === "QUALITY" ? "جودة" : "تجريبية"}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-2 text-left">
                      <div className="flex flex-nowrap items-center justify-end gap-1">
                        <Link href={`/admin/services/${s.id}`} title="تصميم الخدمة" aria-label="تصميم الخدمة" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#182A36] text-white font-bold whitespace-nowrap">
                          <Edit3 className="w-3.5 h-3.5" /> تصميم
                        </Link>
                        {s.isTemplate && (
                          <button onClick={() => openClone(s, true)} title="بدء خدمة من قالب" aria-label="بدء خدمة من قالب" className="p-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer">
                            <LayoutTemplate className="w-4 h-4" />
                          </button>
                        )}
                        <button onClick={() => openClone(s, false)} title="نسخ الخدمة" aria-label="نسخ الخدمة" className="p-1.5 rounded border border-[#182A36] text-[#182A36] cursor-pointer">
                          <Copy className="w-4 h-4" />
                        </button>
                        <button onClick={() => toggleTemplate(s)} title={s.isTemplate ? "إلغاء قالب" : "حفظ كقالب"} aria-label={s.isTemplate ? "إلغاء قالب" : "حفظ كقالب"} className="p-1.5 rounded border border-indigo-300 text-indigo-700 cursor-pointer">
                          {s.isTemplate ? <BookmarkX className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                        </button>
                        {s.status !== "PUBLISHED" && (
                          <Link href={`/admin/services/${s.id}/launch`} title={s.environment === "QUALITY" ? "إطلاق" : "الجودة والإطلاق"} aria-label={s.environment === "QUALITY" ? "إطلاق" : "الجودة والإطلاق"} className="p-1.5 rounded bg-[#1B8354] text-white">
                            <Rocket className="w-4 h-4" />
                          </Link>
                        )}
                        <button onClick={() => download(`/api/services/export?format=json&id=${s.id}`)} className="p-1.5 rounded border border-slate-300 text-slate-600 hover:border-[#1B8354] cursor-pointer" title="تنزيل الملف JSON" aria-label="تنزيل الملف JSON">
                          <FileJson className="w-4 h-4" />
                        </button>
                        <Link href={`/services/${s.id}`} className="p-1.5 rounded border border-slate-300 text-slate-600 hover:border-[#1B8354]" title="معاينة في بوابة المستفيد" aria-label="معاينة في بوابة المستفيد">
                          <ExternalLink className="w-4 h-4" />
                        </Link>
                        <button onClick={() => handleDelete(s.id, s.name)} title="حذف الخدمة" aria-label="حذف الخدمة" className="p-1.5 rounded text-rose-500 hover:bg-rose-50 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {cloneTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg p-5 space-y-4">
            <h2 className="text-sm font-extrabold text-slate-800">
              {cloneFromTemplate ? "بدء خدمة من قالب" : "نسخ الخدمة"} — {cloneTarget.name}
              <span className="text-slate-400 font-mono"> ({cloneTarget.code})</span>
            </h2>
            <p className="text-slate-600 leading-relaxed">
              تُنسخ البطاقة والشروط والقواعد والنموذج والمخرجات ومسار المعالجة كاملًا،
              وتُحفظ النسخة مسودة في البيئة التجريبية دائمًا.
            </p>
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2.5 font-semibold leading-relaxed">
              تنبيه: روابط الخدمة (طلب الخدمة في البيئتين، دليل الاستخدام، اتفاقية مستوى الخدمة، الفيديو)
              وإعدادات التكامل وموصلات WSO2 تُنسخ كما هي من الأصل — راجعها وعدّلها قبل الإطلاق.
            </div>
            <div>
              <label className={labelCls}>كود الخدمة الجديدة</label>
              <input value={cloneCode} onChange={(e) => setCloneCode(e.target.value)}
                placeholder="مثال: SRV-NEW-01" className={`${selectCls} font-mono`} dir="ltr" />
            </div>
            <div>
              <label className={labelCls}>اسم الخدمة الجديدة</label>
              <input value={cloneName} onChange={(e) => setCloneName(e.target.value)}
                placeholder="اسم الخدمة الجديدة" className={selectCls} />
            </div>
            <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={cloneAsTemplate}
                onChange={(e) => setCloneAsTemplate(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
              حفظ النسخة كقالب (لا تظهر للمستفيدين)
            </label>
            {cloneError && <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-3 py-2.5 font-semibold">{cloneError}</div>}
            <div className="flex gap-2">
              <button onClick={submitClone} disabled={cloneBusy || !cloneCode.trim() || !cloneName.trim()}
                className="px-4 py-2 rounded-lg bg-[#1B8354] hover:bg-[#146C43] disabled:opacity-50 text-white font-bold cursor-pointer">
                {cloneBusy ? "جاري النسخ..." : cloneFromTemplate ? "بدء الخدمة" : "نسخ الخدمة"}
              </button>
              <button onClick={() => setCloneTarget(null)} disabled={cloneBusy}
                className="px-4 py-2 rounded-lg border border-slate-300 font-bold cursor-pointer">إلغاء</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
