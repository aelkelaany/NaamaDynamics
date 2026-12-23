// بحث الخدمات بفلاتر وثيقة نما التسعة (ص31–32): صندوق البحث، التصنيف،
// نوع الخدمات، تاريخ بداية النشر، تاريخ نهاية النشر، النظام المالك للخدمة،
// المستفيدون من الخدمة، القطاع، الخدمة الرئيسية.
// «نوع الخدمات» في الوثيقة قائمة من جدول أنواع خدمات غير معرّف فيها؛
// يُشتق هنا من خصائص الخدمة المعدة فعلًا (تراخيص/مخصصة/موسمية/خارجي/تجريبية).
import type { ParsedService } from "./types";
import { BENEFICIARY_LABELS } from "./types";

export interface ServiceSearchFilters {
  q?: string;
  classification?: string;
  serviceType?: string;
  publishFrom?: string;
  publishTo?: string;
  systemId?: string;
  beneficiary?: string;
  sector?: string;
  parentServiceId?: string;
  status?: string;
  environment?: string;
  subGroupId?: string;
}

export const SERVICE_TYPE_OPTIONS: { value: string; label: string; flag: keyof ParsedService }[] = [
  { value: "LICENSING", label: "خدمة تراخيص", flag: "isLicensing" },
  { value: "CUSTOM", label: "خدمة مخصصة", flag: "isCustom" },
  { value: "SEASONAL", label: "خدمة موسمية", flag: "isSeasonal" },
  { value: "EXTERNAL", label: "خدمة خارجية", flag: "isExternal" },
  { value: "BETA", label: "نسخة تجريبية", flag: "isBeta" },
];

export function filtersFromSearchParams(sp: URLSearchParams): ServiceSearchFilters {
  const get = (k: string) => {
    const v = sp.get(k)?.trim();
    return v && v !== "ALL" ? v : undefined;
  };
  return {
    q: get("q"),
    classification: get("classification"),
    serviceType: get("serviceType"),
    publishFrom: get("publishFrom"),
    publishTo: get("publishTo"),
    systemId: get("systemId"),
    beneficiary: get("beneficiary"),
    sector: get("sector"),
    parentServiceId: get("parentServiceId"),
    status: get("status"),
    environment: get("environment"),
    subGroupId: get("subGroupId"),
  };
}

/** يحوّل تاريخ نشر الخدمة (هجري 1448/06/01 أو ميلادي) إلى رقم ميلادي تقريبي قابل للمقارنة. */
export function publishDateValue(raw: string): number | null {
  const m = String(raw || "").trim().match(/^(\d{3,4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  let [, y, mo, d] = [0, Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1600) {
    // هجري ← ميلادي تقريبيًا (يكفي لفلترة نطاق تاريخ النشر)
    const approx = y * 0.970224 + 621.5643;
    y = Math.floor(approx);
  }
  return y * 10000 + mo * 100 + d;
}

function filterDateValue(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
}

export function validatePublishRange(f: ServiceSearchFilters): string | null {
  const from = filterDateValue(f.publishFrom);
  const to = filterDateValue(f.publishTo);
  if (f.publishFrom && from === null) return "تاريخ بداية النشر غير صالح.";
  if (f.publishTo && to === null) return "تاريخ نهاية النشر غير صالح.";
  if (from !== null && to !== null && to < from)
    return "تاريخ نهاية النشر يجب أن يكون أكبر من تاريخ بداية النشر أو يساويه.";
  return null;
}

export function applyServiceFilters(
  services: ParsedService[],
  f: ServiceSearchFilters
): ParsedService[] {
  const q = f.q?.toLowerCase();
  const from = filterDateValue(f.publishFrom);
  const to = filterDateValue(f.publishTo);
  const typeOpt = SERVICE_TYPE_OPTIONS.find((o) => o.value === f.serviceType);
  return services.filter((s) => {
    if (f.status && s.status !== f.status) return false;
    if (f.environment && s.environment !== f.environment) return false;
    if (f.systemId && s.systemId !== f.systemId) return false;
    if (f.subGroupId && s.subGroupId !== f.subGroupId) return false;
    if (f.classification && s.classification !== f.classification) return false;
    if (f.sector && s.sectorName !== f.sector) return false;
    if (f.parentServiceId && s.parentServiceId !== f.parentServiceId) return false;
    if (f.beneficiary && !s.beneficiaryTypes.includes(f.beneficiary as never)) return false;
    if (typeOpt && !s[typeOpt.flag]) return false;
    if (from !== null || to !== null) {
      const v = publishDateValue(s.launchDate);
      if (v === null) return false;
      if (from !== null && v < from) return false;
      if (to !== null && v > to) return false;
    }
    if (q) {
      const hay = [
        s.code, s.name, s.nameEn, s.description, s.descriptionEn, s.overview,
        s.sectorName, s.classification, s.system?.nameAr || "",
        ...(s.tags || []), ...(s.tagsEn || []),
        ...s.beneficiaryTypes.map((b) => BENEFICIARY_LABELS[b] || b),
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
