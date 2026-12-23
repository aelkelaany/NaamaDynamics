// المخرجات المتعددة وانتهاء المخرج (اعتماد أحمد 2026-12-23):
// تعريف مخرج واحد أو أكثر للخدمة في Service.outputs (JSON)، وكل مخرج يُصدر
// حتميًا عند انتقال الطلب لمرحلته، ويُحفظ صادرًا في ServiceRequest.issuedOutputs.
// هذا الملف نقي (بلا Prisma) ليُستخدم في الخادم والواجهة معًا؛
// منطق الإصدار/التنبيه/الإلغاء الخادمي في service-outputs-server.ts.
import {
  normalizeLetterTemplate,
  type LetterTemplateSettings,
} from "./letter-template";

export const COMPLETED_STAGE_CODE = "COMPLETED";
export const DEFAULT_VALIDITY_DAYS = 365;
export const DEFAULT_NOTIFY_BEFORE_DAYS = 30;
export const PRIMARY_OUTPUT_ID = "primary";

/** تعريف مخرج كما يُضبط في إعداد الخدمة (Service.outputs: مصفوفة JSON). */
export interface ServiceOutputDef {
  id: string; // معرف ثابت داخل الخدمة، به يُمنع تكرار الإصدار لنفس الطلب
  name: string; // اسم المخرج الظاهر (مثال: خطاب تأييد، ترخيص تشغيلي)
  type: string; // LETTER | CERTIFICATE | PERMIT | LICENSE | ... (نص حر مضبوط)
  stageCode: string; // كود مرحلة الإصدار، أو COMPLETED عند الاكتمال المقبول
  numberPrefix: string; // بادئة الرقم (مثال: MEWA-)
  serialDigits: number; // عدد أرقام التسلسل بعد السنة
  validityDays: number; // مدة الصلاحية بالأيام من الإصدار (الافتراضي 365)
  notifyBeforeDays: number; // تنبيه المستفيد قبل الانتهاء بهذا العدد من الأيام (0 = بلا تنبيه)
  title?: string; // عنوان القالب (يُشتق من letterTemplate إن غاب)
  body?: string; // متن القالب بمتغيرات {{...}} (يُشتق من letterTemplate إن غاب)
  signatoryTitle?: string; // مسمى الموقّع (يُشتق من letterTemplate إن غاب)
}

export type IssuedOutputStoredStatus = "ACTIVE" | "REVOKED";
export type IssuedOutputEffectiveStatus = "ACTIVE" | "EXPIRED" | "REVOKED";

export const OUTPUT_STATUS_LABELS: Record<IssuedOutputEffectiveStatus, string> = {
  ACTIVE: "سارٍ",
  EXPIRED: "منتهٍ",
  REVOKED: "ملغى",
};

export const OUTPUT_TYPE_LABELS: Record<string, string> = {
  LETTER: "خطاب",
  CERTIFICATE: "شهادة",
  PERMIT: "تصريح",
  LICENSE: "ترخيص",
  APPROVAL: "موافقة",
  CARD: "بطاقة",
};

export function outputTypeLabel(type: string): string {
  return OUTPUT_TYPE_LABELS[type] || type || "مخرج";
}

/** مخرج صادر فعليًا على طلب (عنصر في ServiceRequest.issuedOutputs). */
export interface IssuedOutput {
  outputId: string;
  name: string;
  type: string;
  stageCode: string; // المرحلة التي صدر عندها
  number: string; // الرقم الفريد: بادئة + سنة + تسلسل
  issuedAt: string; // ISO
  expiresAt: string; // ISO = issuedAt + validityDays
  validityDays: number;
  notifyBeforeDays: number;
  status: IssuedOutputStoredStatus; // الانتهاء يُشتق من expiresAt ولا يُخزن
  revokedAt?: string | null;
  revokeReason?: string | null;
  revokedBy?: string | null;
  expiryNotifiedAt?: string | null; // به يُرسل تنبيه الانتهاء مرة واحدة فقط
  snapshot: {
    template: LetterTemplateSettings; // لقطة القالب وقت الإصدار
    data: Record<string, string>; // لقطة بيانات القالب وقت الإصدار
  };
  // يُضاف عند التسلسل/العرض فقط:
  effectiveStatus?: IssuedOutputEffectiveStatus;
  statusLabel?: string;
}

function parseJson(input: unknown): unknown {
  if (typeof input !== "string") return input;
  try {
    return JSON.parse(input || "[]");
  } catch {
    return null;
  }
}

function cleanStr(v: unknown, max = 300): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function clampInt(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function slugId(v: unknown, index: number): string {
  const raw = cleanStr(v, 80).replace(/[^A-Za-z0-9_-]/g, "-").replace(/^-+|-+$/g, "");
  return raw || `output-${index + 1}`;
}

/**
 * تطبيع آمن لقائمة مخرجات مضبوطة صراحة: عناصر ناقصة تُستكمل بقيم افتراضية،
 * والمعرفات المكررة تُفرّد بلاحقة، ولا يُخترع مخرج من لا شيء (فارغ = فارغ).
 */
export function normalizeExplicitOutputs(input: unknown): ServiceOutputDef[] {
  const parsed = parseJson(input);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: ServiceOutputDef[] = [];
  parsed.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const o = item as Record<string, unknown>;
    let id = slugId(o.id, index);
    if (seen.has(id)) {
      let n = 2;
      while (seen.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    seen.add(id);
    const title = cleanStr(o.title, 300);
    const body = typeof o.body === "string" ? o.body.slice(0, 8000) : "";
    const signatoryTitle = cleanStr(o.signatoryTitle, 300);
    out.push({
      id,
      name: cleanStr(o.name) || title || `مخرج ${index + 1}`,
      type: (cleanStr(o.type, 40) || "LETTER").toUpperCase(),
      stageCode: cleanStr(o.stageCode, 120) || COMPLETED_STAGE_CODE,
      numberPrefix: cleanStr(o.numberPrefix, 40),
      serialDigits: clampInt(o.serialDigits, 6, 1, 12),
      validityDays: clampInt(o.validityDays, DEFAULT_VALIDITY_DAYS, 1, 36500),
      notifyBeforeDays: clampInt(o.notifyBeforeDays, DEFAULT_NOTIFY_BEFORE_DAYS, 0, 3650),
      ...(title ? { title } : {}),
      ...(body.trim() ? { body } : {}),
      ...(signatoryTitle ? { signatoryTitle } : {}),
    });
  });
  return out;
}

export function hasExplicitOutputs(input: unknown): boolean {
  return normalizeExplicitOutputs(input).length > 0;
}

/** المخرج الافتراضي الواحد المشتق من قالب الخطاب الحالي (توافق ما قبل المخرجات المتعددة). */
export function defaultOutputFromLetterTemplate(
  letterTemplateInput: unknown
): ServiceOutputDef {
  const t = normalizeLetterTemplate(letterTemplateInput);
  return {
    id: PRIMARY_OUTPUT_ID,
    name: t.title,
    type: "LETTER",
    stageCode: COMPLETED_STAGE_CODE,
    numberPrefix: t.numberPrefix,
    serialDigits: t.sequenceDigits,
    validityDays: DEFAULT_VALIDITY_DAYS,
    notifyBeforeDays: DEFAULT_NOTIFY_BEFORE_DAYS,
    title: t.title,
    body: t.body,
    signatoryTitle: t.signerTitle,
  };
}

/**
 * المخرجات الفعالة لخدمة: المضبوطة صراحة إن وُجدت، وإلا مخرج واحد افتراضي
 * من letterTemplate (يُصدر عند الاكتمال المقبول كما كان) ما لم تُعطَّل الشهادة.
 * إيقاف الإصدار كليًا يكون بـ issueCertificate=false مع عدم ضبط مخرجات صريحة.
 */
export function effectiveServiceOutputs(
  outputsInput: unknown,
  letterTemplateInput: unknown,
  issueCertificate?: boolean | null
): ServiceOutputDef[] {
  const explicit = normalizeExplicitOutputs(outputsInput);
  if (explicit.length > 0) return explicit;
  if (issueCertificate === false) return [];
  return [defaultOutputFromLetterTemplate(letterTemplateInput)];
}

/** قالب المخرج الفعلي: قالب خطاب الخدمة مع تجاوزات المخرج (عنوان/متن/موقّع/ترقيم). */
export function outputTemplate(
  def: ServiceOutputDef,
  letterTemplateInput: unknown
): LetterTemplateSettings {
  const base = normalizeLetterTemplate(letterTemplateInput);
  return {
    ...base,
    title: def.title || base.title,
    body: def.body || base.body,
    signerTitle: def.signatoryTitle || base.signerTitle,
    numberPrefix: def.numberPrefix,
    sequenceDigits: def.serialDigits,
  };
}

/** صيغة رقم المخرج: بادئة + سنة الإصدار + تسلسل بعدد الأرقام المضبوط. */
export function formatOutputNumber(
  def: Pick<ServiceOutputDef, "numberPrefix" | "serialDigits">,
  year: number,
  sequence: number
): string {
  return `${def.numberPrefix}${year}${String(sequence).padStart(def.serialDigits, "0")}`;
}

export function outputExpiresAt(issuedAt: Date, validityDays: number): Date {
  const d = new Date(issuedAt);
  d.setDate(d.getDate() + validityDays);
  return d;
}

/** الحالة الفعلية الآن: ملغى يغلب، ثم منتهٍ بتجاوز تاريخ الانتهاء، وإلا سارٍ. */
export function effectiveOutputStatus(
  output: Pick<IssuedOutput, "status" | "expiresAt">,
  now: Date = new Date()
): IssuedOutputEffectiveStatus {
  if (output.status === "REVOKED") return "REVOKED";
  const exp = new Date(output.expiresAt);
  if (!Number.isNaN(exp.getTime()) && exp.getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

export function withEffectiveStatus(
  output: IssuedOutput,
  now: Date = new Date()
): IssuedOutput {
  const effectiveStatus = effectiveOutputStatus(output, now);
  return { ...output, effectiveStatus, statusLabel: OUTPUT_STATUS_LABELS[effectiveStatus] };
}

/** تطبيع آمن للمخرجات الصادرة المحفوظة (JSON)؛ التالف يُسقط ولا يكسر القراءة. */
export function parseIssuedOutputs(input: unknown): IssuedOutput[] {
  const parsed = parseJson(input);
  if (!Array.isArray(parsed)) return [];
  const out: IssuedOutput[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const number = cleanStr(o.number, 120);
    const outputId = cleanStr(o.outputId, 80);
    if (!number || !outputId) continue;
    const issuedAt = cleanStr(o.issuedAt, 60);
    const validityDays = clampInt(o.validityDays, DEFAULT_VALIDITY_DAYS, 1, 36500);
    let expiresAt = cleanStr(o.expiresAt, 60);
    if (!expiresAt && issuedAt) {
      const issued = new Date(issuedAt);
      if (!Number.isNaN(issued.getTime())) {
        expiresAt = outputExpiresAt(issued, validityDays).toISOString();
      }
    }
    const snap =
      o.snapshot && typeof o.snapshot === "object"
        ? (o.snapshot as Record<string, unknown>)
        : {};
    const data: Record<string, string> = {};
    if (snap.data && typeof snap.data === "object") {
      for (const [k, v] of Object.entries(snap.data as Record<string, unknown>)) {
        data[k] = v == null ? "" : String(v);
      }
    }
    out.push({
      outputId,
      name: cleanStr(o.name) || "مخرج",
      type: (cleanStr(o.type, 40) || "LETTER").toUpperCase(),
      stageCode: cleanStr(o.stageCode, 120),
      number,
      issuedAt,
      expiresAt,
      validityDays,
      notifyBeforeDays: clampInt(o.notifyBeforeDays, DEFAULT_NOTIFY_BEFORE_DAYS, 0, 3650),
      status: o.status === "REVOKED" ? "REVOKED" : "ACTIVE",
      revokedAt: cleanStr(o.revokedAt, 60) || null,
      revokeReason: cleanStr(o.revokeReason, 1000) || null,
      revokedBy: cleanStr(o.revokedBy, 300) || null,
      expiryNotifiedAt: cleanStr(o.expiryNotifiedAt, 60) || null,
      snapshot: { template: normalizeLetterTemplate(snap.template), data },
    });
  }
  return out;
}

/** هل دخل المخرج مدة التنبيه قبل الانتهاء ولم يُنبَّه بعد؟ */
export function isExpiryNotificationDue(
  output: IssuedOutput,
  now: Date = new Date()
): boolean {
  if (output.status === "REVOKED" || output.expiryNotifiedAt) return false;
  if (!output.notifyBeforeDays || output.notifyBeforeDays <= 0) return false;
  const exp = new Date(output.expiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  const notifyFrom = new Date(exp);
  notifyFrom.setDate(notifyFrom.getDate() - output.notifyBeforeDays);
  return now.getTime() >= notifyFrom.getTime();
}
