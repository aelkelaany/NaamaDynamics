import { normalizeLetterTemplate } from "./letter-template";
import { normalizeExplicitOutputs } from "./service-outputs";
import { normalizeScheduling } from "./scheduling";
import type {
  ServiceAttachmentItem,
  ServiceFaqItem,
  ServiceStepItem,
  ServiceTermItem,
} from "./types";

// حقول إعداد بطاقة الخدمة (وثيقة تحليل نظام إدارة الخدمات – إضافة خدمة جديدة)
// تطبيع موحد بين مسارات API والتسلسل، مع توافق خلفي للبيانات القديمة.

export const SERVICE_STRING_FIELDS = [
  "parentServiceId",
  "sectorName",
  "classification",
  "descriptionEn",
  "overviewEn",
  "prodRequestUrlAr",
  "prodRequestUrlEn",
  "testRequestUrlAr",
  "testRequestUrlEn",
  "testPublishDate",
  "userGuideUrlAr",
  "userGuideUrlEn",
  "serviceLanguage",
  "slaAgreementUrl",
  "beneficiarySubTypes",
] as const;

export const SERVICE_BOOLEAN_FIELDS = [
  "isActive",
  "isBeta",
  "isCustom",
  "isLicensing",
  "isSeasonal",
  "isExternal",
  "isNaamaApp",
  "isMobileOnly",
  "isSeparateApp",
  "isTawakkalna",
  "isWhatsapp",
  "prodPublished",
  "testPublished",
] as const;

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return v === undefined || v === null ? fallback : Boolean(v);
}

export function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** الشروط: تقبل نصوصًا قديمة أو كائنات كاملة، وتعيد كائنات موحدة. */
export function normalizeTerms(input: unknown): ServiceTermItem[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item, i): ServiceTermItem => {
      if (typeof item === "string") {
        return { descriptionAr: item, descriptionEn: "", sortOrder: i + 1, link: "", isActive: true };
      }
      const o = (item ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: str(o.descriptionAr ?? o.text ?? o.description),
        descriptionEn: str(o.descriptionEn),
        sortOrder: num(o.sortOrder, i + 1),
        link: str(o.link ?? o.url),
        isActive: bool(o.isActive, true),
      };
    })
    .filter((t) => t.descriptionAr.trim() || t.descriptionEn.trim());
}

/** المرفقات: تقبل نصوصًا قديمة (requiredDocs) أو كائنات كاملة. */
export function normalizeAttachments(input: unknown): ServiceAttachmentItem[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item, i): ServiceAttachmentItem => {
      if (typeof item === "string") {
        return { descriptionAr: item, descriptionEn: "", sortOrder: i + 1, isActive: true, isRequired: true };
      }
      const o = (item ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: str(o.descriptionAr ?? o.text ?? o.description),
        descriptionEn: str(o.descriptionEn),
        sortOrder: num(o.sortOrder, i + 1),
        isActive: bool(o.isActive, true),
        isRequired: bool(o.isRequired, true),
      };
    })
    .filter((a) => a.descriptionAr.trim() || a.descriptionEn.trim());
}

export function normalizeServiceSteps(input: unknown): ServiceStepItem[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item, i): ServiceStepItem => {
      const o = (item ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: str(o.descriptionAr ?? o.text ?? o.description),
        descriptionEn: str(o.descriptionEn),
        sortOrder: num(o.sortOrder, i + 1),
        isActive: bool(o.isActive, true),
      };
    })
    .filter((s) => s.descriptionAr.trim() || s.descriptionEn.trim());
}

export function normalizeFaqs(input: unknown): ServiceFaqItem[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item, i): ServiceFaqItem => {
      const o = (item ?? {}) as Record<string, unknown>;
      return {
        questionAr: str(o.questionAr),
        answerAr: str(o.answerAr),
        questionEn: str(o.questionEn),
        answerEn: str(o.answerEn),
        target: str(o.target),
        sortOrder: num(o.sortOrder, i + 1),
        isActive: bool(o.isActive, true),
      };
    })
    .filter((f) => f.questionAr.trim() || f.questionEn.trim() || f.answerAr.trim());
}

function normalizeStringArray(input: unknown): string[] {
  if (Array.isArray(input)) return input.map(str).map((s) => s.trim()).filter(Boolean);
  if (typeof input === "string") {
    return input.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

type Body = Record<string, unknown>;

/**
 * يستخرج حقول إعداد الخدمة من جسم الطلب بصيغة جاهزة لـ Prisma.
 * عند تمرير existing (تعديل) تُحفظ القيم الحالية لما لم يُرسل.
 */
export interface ServiceSetupData {
  [key: string]: string | boolean;
  requiredDocs: string;
  terms: string;
  attachments: string;
  serviceSteps: string;
  faqs: string;
  letterTemplate: string;
  outputs: string;
  videoUrls: string;
  tagsEn: string;
}

export function serviceSetupDataFromBody(
  body: Body,
  existing?: Record<string, unknown>
): ServiceSetupData {
  const data: Record<string, string | boolean> = {};

  for (const field of SERVICE_STRING_FIELDS) {
    data[field] =
      body[field] !== undefined ? str(body[field]).trim() : str(existing?.[field]);
  }
  for (const field of SERVICE_BOOLEAN_FIELDS) {
    data[field] =
      body[field] !== undefined
        ? Boolean(body[field])
        : bool(existing?.[field], field === "isActive");
  }

  data.videoUrls = JSON.stringify(
    body.videoUrls !== undefined
      ? normalizeStringArray(body.videoUrls)
      : parseJsonArray<string>(existing?.videoUrls as string)
  );
  data.tagsEn = JSON.stringify(
    body.tagsEn !== undefined
      ? normalizeStringArray(body.tagsEn)
      : parseJsonArray<string>(existing?.tagsEn as string)
  );
  data.serviceSteps = JSON.stringify(
    body.serviceSteps !== undefined
      ? normalizeServiceSteps(body.serviceSteps)
      : normalizeServiceSteps(parseJsonArray(existing?.serviceSteps as string))
  );
  data.faqs = JSON.stringify(
    body.faqs !== undefined
      ? normalizeFaqs(body.faqs)
      : normalizeFaqs(parseJsonArray(existing?.faqs as string))
  );

  // المرفقات: كائنات كاملة، مع مزامنة requiredDocs النصية للتوافق مع الشاشات الحالية
  const attachments =
    body.attachments !== undefined
      ? normalizeAttachments(body.attachments)
      : body.requiredDocs !== undefined
        ? normalizeAttachments(body.requiredDocs)
        : normalizeAttachments(
            parseJsonArray(existing?.attachments as string).length > 0
              ? parseJsonArray(existing?.attachments as string)
              : parseJsonArray(existing?.requiredDocs as string)
          );
  data.attachments = JSON.stringify(attachments);
  data.requiredDocs = JSON.stringify(
    attachments.filter((a) => a.isActive).map((a) => a.descriptionAr).filter(Boolean)
  );

  // الشروط: كائنات كاملة في عمود terms، والنص العربي يُشتق عند التسلسل
  const termsInput = body.termsDetails !== undefined ? body.termsDetails : body.terms;
  const terms =
    termsInput !== undefined
      ? normalizeTerms(termsInput)
      : normalizeTerms(parseJsonArray(existing?.terms as string));
  data.terms = JSON.stringify(terms);
  data.letterTemplate = JSON.stringify(
    normalizeLetterTemplate(body.letterTemplate !== undefined ? body.letterTemplate : existing?.letterTemplate)
  );
  // المخرجات المتعددة: تُحفظ كما ضُبطت صراحة (فارغ = مخرج افتراضي من القالب وقت الإصدار)
  data.outputs =
    body.outputs !== undefined
      ? JSON.stringify(normalizeExplicitOutputs(body.outputs))
      : typeof existing?.outputs === "string"
        ? existing.outputs
        : "[]";
  // جدولة مواعيد وقالب (2026-12-23)
  data.scheduling = JSON.stringify(
    normalizeScheduling(body.scheduling !== undefined ? body.scheduling : existing?.scheduling)
  );
  data.isTemplate =
    body.isTemplate !== undefined ? Boolean(body.isTemplate) : bool(existing?.isTemplate, false);

  return data as ServiceSetupData;
}
