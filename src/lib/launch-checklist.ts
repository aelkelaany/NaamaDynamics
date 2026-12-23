import type { ParsedService } from "./types";
import { isBilingualServiceLanguage } from "./bilingual-check";

// شاشة الإطلاق (قرار أحمد 2026-12-22): الخدمة تُحفظ مسودة، تُستعرض وتُجرَّب
// داخليًا، ولا تُطلق إلا بعد اكتمال بيانات البطاقة والانتهاء من إجراءات الجودة.

export interface QualityChecklist {
  cardReviewed: boolean; // مراجعة بطاقة الخدمة كما تظهر للمستفيد
  endToEndTested: boolean; // تجربة الخدمة من البداية للنهاية
  termsDocsReviewed: boolean; // مراجعة الشروط والمستندات المطلوبة
  contentApproved: boolean; // اعتماد المحتوى
  confirmedBy?: string;
  confirmedAt?: string;
}

export const EMPTY_QUALITY: QualityChecklist = {
  cardReviewed: false,
  endToEndTested: false,
  termsDocsReviewed: false,
  contentApproved: false,
};

export const QUALITY_ITEMS: Array<{ key: keyof QualityChecklist; label: string }> = [
  { key: "cardReviewed", label: "مراجعة بطاقة الخدمة كما تظهر للمستفيد في الاستعراض" },
  { key: "endToEndTested", label: "تجربة الخدمة من البداية للنهاية (تقديم تجريبي كامل)" },
  { key: "termsDocsReviewed", label: "مراجعة الشروط والمستندات المطلوبة" },
  { key: "contentApproved", label: "اعتماد المحتوى نهائيًا" },
];

export function normalizeQuality(input: unknown): QualityChecklist {
  const o = (input ?? {}) as Record<string, unknown>;
  return {
    cardReviewed: Boolean(o.cardReviewed),
    endToEndTested: Boolean(o.endToEndTested),
    termsDocsReviewed: Boolean(o.termsDocsReviewed),
    contentApproved: Boolean(o.contentApproved),
    confirmedBy: typeof o.confirmedBy === "string" ? o.confirmedBy : undefined,
    confirmedAt: typeof o.confirmedAt === "string" ? o.confirmedAt : undefined,
  };
}

export interface LaunchCheckItem {
  key: string;
  label: string;
  ok: boolean;
  required: boolean;
  tab: "card" | "form" | "workflow";
  hint: string;
}

const filled = (v?: string | null) => Boolean(v && v.trim());

export function evaluateLaunchChecklist(s: ParsedService): LaunchCheckItem[] {
  const channels =
    s.isNaamaApp || s.isTawakkalna || s.isWhatsapp || s.isSeparateApp || s.isMobileOnly;
  const formFields = (s.formSchema || []).reduce(
    (n, step) => n + (step.sections || []).reduce((m, sec) => m + (sec.fields?.length || 0), 0),
    0
  );
  // الإنجليزية إلزامية فقط إن كانت لغة الخدمة ثنائية؛ للعربية فقط هي تنبيه
  // في تقرير اكتمال ثنائي اللغة لا مانع إطلاق (اعتماد أحمد 2026-12-23).
  const bilingual = isBilingualServiceLanguage(s.serviceLanguage);
  const item = (
    key: string,
    label: string,
    ok: boolean,
    tab: LaunchCheckItem["tab"],
    hint: string,
    required = true
  ): LaunchCheckItem => ({ key, label, ok, required, tab, hint });

  return [
    item("nameAr", "اسم الخدمة بالعربية", filled(s.name), "card", "أدخل اسم الخدمة في بطاقة الخدمة"),
    item("nameEn", "اسم الخدمة بالإنجليزية", filled(s.nameEn), "card", "أدخل الاسم الإنجليزي (إجباري لخدمة ثنائية اللغة)", bilingual),
    item("description", "الوصف المختصر", filled(s.description), "card", "أدخل الوصف المختصر الذي يظهر أعلى البطاقة"),
    item("descriptionEn", "الوصف المختصر بالإنجليزية", filled(s.descriptionEn), "card", "أدخل الوصف الإنجليزي (إجباري لخدمة ثنائية اللغة)", bilingual),
    item("overview", "النظرة العامة (الوصف المفصل)", filled(s.overview), "card", "أدخل النظرة العامة في تبويب البطاقة"),
    item("parentService", "الخدمة الرئيسية", filled(s.parentServiceId), "card", "اختر الخدمة الرئيسية (إجباري في وثيقة نما)"),
    item("system", "نظام الخدمة", filled(s.systemId), "card", "اختر نظام الخدمة (إجباري في وثيقة نما)"),
    item("overviewEn", "الوصف التفصيلي بالإنجليزية", filled(s.overviewEn), "card", "أدخل الوصف التفصيلي بالإنجليزية (إجباري لخدمة ثنائية اللغة)", bilingual),
    item("sector", "القطاع", filled(s.sectorName), "card", "اختر/أدخل القطاع (يُستدعى من نما، اختياري في الوثيقة)", false),
    item("classification", "تصنيف الخدمة", filled(s.classification), "card", "أدخل تصنيف الخدمة"),
    item("beneficiaries", "العملاء المستهدفون", (s.beneficiaryTypes || []).length > 0, "card", "اختر فئة مستفيد واحدة على الأقل"),
    item("language", "لغة الخدمة", filled(s.serviceLanguage), "card", "حدد لغة الخدمة"),
    item("responseTime", "مدة التجاوب", filled(s.responseTime), "card", "أدخل مدة التجاوب (مثل: فوري)"),
    item("fees", "رسوم الخدمة", filled(s.fees), "card", "أدخل الرسوم أو «مجاناً»"),
    item("launchDate", "تاريخ إطلاق الخدمة", filled(s.launchDate), "card", "أدخل تاريخ الإطلاق"),
    item("slaAgreementUrl", "رابط اتفاقية مستوى الخدمة", filled(s.slaAgreementUrl), "card", "أدخل رابط اتفاقية مستوى الخدمة كما يظهر في بطاقة نما"),
    item("channels", "قنوات تقديم الخدمة", Boolean(channels), "card", "فعّل قناة تقديم واحدة على الأقل (نما/توكلنا/واتساب...)"),
    item("steps", "خطوات الخدمة", (s.serviceSteps || []).some((x) => x.isActive !== false), "card", "أضف خطوات الخدمة كما تظهر للمستفيد"),
    item("terms", "الشروط والأحكام", (s.termsDetails || []).length > 0 || (s.terms || []).length > 0 || Boolean(s.termsFile), "card", "أضف بنود الشروط والأحكام أو ارفع ملفها PDF"),
    item("attachments", "المستندات المطلوبة", (s.attachments || []).length > 0, "card", "أضف المستندات/المرفقات المطلوبة"),
    item("faqs", "الأسئلة الشائعة", (s.faqs || []).length > 0, "card", "أضف أسئلة شائعة إن وُجدت في وثيقة الخدمة", false),
    item("form", "نموذج التقديم", formFields > 0, "form", "صمم نموذج التقديم بحقل واحد على الأقل"),
    item("workflow", "مسار المعالجة", Boolean(s.workflowId) || (s.workflowSteps || []).length > 0, "workflow", "اربط الخدمة بمسار معالجة"),
  ];
}

export function launchBlockers(s: ParsedService, quality: QualityChecklist): string[] {
  const blockers = evaluateLaunchChecklist(s)
    .filter((i) => i.required && !i.ok)
    .map((i) => i.label);
  for (const q of QUALITY_ITEMS) {
    if (!quality[q.key]) blockers.push(`إجراء جودة غير مؤكد: ${q.label}`);
  }
  return blockers;
}
