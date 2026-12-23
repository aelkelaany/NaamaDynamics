import type { ParsedService } from "./types";

// فحص اكتمال ثنائي اللغة (اعتماد أحمد 2026-12-23):
// إن كانت لغة الخدمة ثنائية (عربية وإنجليزية) فالترجمة الإنجليزية إلزامية
// وتمنع الإطلاق عند نقصها، وإن كانت عربية فقط فالنقص تنبيه لا يمنع الإطلاق.
// الفحص يقتصر على ما له مقابل إنجليزي فعلي في بنية types الحالية، وما لا
// مقابل له يُذكر حدًّا للبنية (limits) لا بندًا ناقصًا.

export type BilingualMissingCategory =
  | "card"
  | "terms"
  | "serviceSteps"
  | "attachments"
  | "faqs"
  | "formFields"
  | "formOptions";

export interface BilingualMissingItem {
  key: string;
  category: BilingualMissingCategory;
  /** تسمية دقيقة للناقص بموضعه، تصلح للعرض ولرسالة رفض الإطلاق. */
  label: string;
  /** موضع البند داخل الخدمة (بطاقة/شرط رقم/خطوة نموذج ← قسم ← حقل). */
  location: string;
  /** اسم الحقل الإنجليزي الناقص في البنية، مثل nameEn أو labelEn. */
  field: string;
  /** النص العربي المقابل إن وُجد، مقتطعًا للتعرف على البند. */
  arabicText?: string;
}

export type ServiceLanguageMode = "BILINGUAL" | "ARABIC_ONLY" | "UNSPECIFIED";

export interface BilingualCheckReport {
  serviceLanguage: string;
  mode: ServiceLanguageMode;
  isBilingual: boolean;
  complete: boolean;
  /** عدد مواضع الترجمة الإنجليزية التي فُحصت فعليًا. */
  checkedCount: number;
  missing: BilingualMissingItem[];
  /** تنبيهات لا تمنع الإطلاق (خدمة عربية فقط ناقصة الإنجليزية مثلًا). */
  warnings: string[];
  /** ما لا مقابل إنجليزي له في البنية الحالية، فلا يُعد ناقصًا. */
  limits: string[];
}

export const BILINGUAL_STRUCTURE_LIMITS: string[] = [
  "عناوين خطوات النموذج (FormStep.title) لا مقابل إنجليزي لها في البنية الحالية، فلا تُفحص.",
  "عناوين أقسام النموذج ووصفها وزر الإضافة (FormSection.title/description/addButtonLabel) لا مقابل إنجليزي لها في البنية الحالية، فلا تُفحص.",
  "خيارات الحقول النصية البسيطة (FormField.options: string[]) لا تحمل labelEn في البنية الحالية، فلا تُفحص؛ الخيارات الغنية (answerOptions) تُفحص لأن لها labelEn.",
];

/** تطبيع نص لغة الخدمة الحر للمطابقة: حالة الأحرف والتشكيل وصور الألف والتاء. */
function normalizeLanguageText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .trim();
}

/**
 * هل لغة الخدمة ثنائية/تشمل الإنجليزية؟
 * serviceLanguage نص حر (مثال الإعداد: «العربية والإنجليزية»، والبذور: «العربية»)،
 * فيُعد ذكر الإنجليزية بأي صورة (إنجليزية/English/EN/ثنائية/لغتين) إلزامًا
 * باكتمال الترجمة الإنجليزية قبل الإطلاق.
 */
export function isBilingualServiceLanguage(
  serviceLanguage: string | null | undefined
): boolean {
  if (!serviceLanguage || !serviceLanguage.trim()) return false;
  const text = normalizeLanguageText(serviceLanguage);
  return (
    /ثنائي/.test(text) ||
    /لغتين/.test(text) ||
    /انجليزي/.test(text) ||
    /انكليزي/.test(text) ||
    /\bbilingual\b/.test(text) ||
    /\benglish\b/.test(text) ||
    /(^|[^a-z])en([^a-z]|$)/.test(text)
  );
}

export function classifyServiceLanguage(
  serviceLanguage: string | null | undefined
): ServiceLanguageMode {
  if (isBilingualServiceLanguage(serviceLanguage)) return "BILINGUAL";
  if (!serviceLanguage || !serviceLanguage.trim()) return "UNSPECIFIED";
  const text = normalizeLanguageText(serviceLanguage);
  if (/عربي/.test(text) || /\barabic\b/.test(text) || /(^|[^a-z])ar([^a-z]|$)/.test(text)) {
    return "ARABIC_ONLY";
  }
  return "UNSPECIFIED";
}

const filled = (v?: string | null) => Boolean(v && v.trim());

function snippet(text?: string | null): string | undefined {
  if (!filled(text)) return undefined;
  const clean = (text as string).trim().replace(/\s+/g, " ");
  return clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
}

const quoted = (text?: string | null) => {
  const s = snippet(text);
  return s ? ` «${s}»` : "";
};

/**
 * يفحص اكتمال الترجمة الإنجليزية لخدمة ويعيد الناقص بندًا بندًا بموضعه:
 * اسم ووصف مختصر وتفصيلي، شروط، خطوات خدمة، مرفقات وصفية، أسئلة شائعة
 * (سؤال وجواب)، وحقول النموذج كلها (labelEn) وخياراتها الغنية (labelEn).
 * البنود غير المفعّلة (isActive=false) لا تظهر للمستفيد فلا تُفحص،
 * والحقول/الخيارات المخفية تُفحص لأن قواعد العمل قد تُظهرها.
 */
export function checkBilingualCompleteness(
  service: ParsedService
): BilingualCheckReport {
  const serviceLanguage = service.serviceLanguage || "";
  const mode = classifyServiceLanguage(serviceLanguage);
  const isBilingual = mode === "BILINGUAL";
  const missing: BilingualMissingItem[] = [];
  let checkedCount = 0;

  const check = (
    key: string,
    category: BilingualMissingCategory,
    field: string,
    englishValue: string | null | undefined,
    label: string,
    location: string,
    arabicText?: string | null
  ) => {
    checkedCount += 1;
    if (!filled(englishValue)) {
      missing.push({
        key,
        category,
        field,
        label,
        location,
        arabicText: snippet(arabicText),
      });
    }
  };

  // بطاقة الخدمة: الاسم والوصف المختصر والتفصيلي بالإنجليزية.
  check(
    "nameEn",
    "card",
    "nameEn",
    service.nameEn,
    `اسم الخدمة بالإنجليزية (nameEn) ناقص${quoted(service.name)}`,
    "بطاقة الخدمة",
    service.name
  );
  check(
    "descriptionEn",
    "card",
    "descriptionEn",
    service.descriptionEn,
    `الوصف المختصر بالإنجليزية (descriptionEn) ناقص${quoted(service.description)}`,
    "بطاقة الخدمة",
    service.description
  );
  check(
    "overviewEn",
    "card",
    "overviewEn",
    service.overviewEn,
    `الوصف التفصيلي بالإنجليزية (overviewEn) ناقص${quoted(service.overview)}`,
    "بطاقة الخدمة",
    service.overview
  );

  // الشروط والأحكام: وصف كل شرط مفعّل بالإنجليزية.
  (service.termsDetails || []).forEach((term, i) => {
    if (term.isActive === false || !filled(term.descriptionAr)) return;
    check(
      `terms[${i}].descriptionEn`,
      "terms",
      "descriptionEn",
      term.descriptionEn,
      `الشرط رقم ${i + 1}${quoted(term.descriptionAr)}: الوصف بالإنجليزية (descriptionEn) ناقص`,
      `الشروط والأحكام ← شرط رقم ${i + 1}`,
      term.descriptionAr
    );
  });

  // خطوات الخدمة كما تظهر للمستفيد.
  (service.serviceSteps || []).forEach((step, i) => {
    if (step.isActive === false || !filled(step.descriptionAr)) return;
    check(
      `serviceSteps[${i}].descriptionEn`,
      "serviceSteps",
      "descriptionEn",
      step.descriptionEn,
      `خطوة الخدمة رقم ${i + 1}${quoted(step.descriptionAr)}: الوصف بالإنجليزية (descriptionEn) ناقص`,
      `خطوات الخدمة ← خطوة رقم ${i + 1}`,
      step.descriptionAr
    );
  });

  // المرفقات/المستندات المطلوبة الوصفية.
  (service.attachments || []).forEach((attachment, i) => {
    if (attachment.isActive === false || !filled(attachment.descriptionAr)) return;
    check(
      `attachments[${i}].descriptionEn`,
      "attachments",
      "descriptionEn",
      attachment.descriptionEn,
      `المرفق رقم ${i + 1}${quoted(attachment.descriptionAr)}: الوصف بالإنجليزية (descriptionEn) ناقص`,
      `المستندات المطلوبة ← مرفق رقم ${i + 1}`,
      attachment.descriptionAr
    );
  });

  // الأسئلة الشائعة: السؤال والجواب كلٌّ على حدة.
  (service.faqs || []).forEach((faq, i) => {
    if (faq.isActive === false) return;
    if (filled(faq.questionAr)) {
      check(
        `faqs[${i}].questionEn`,
        "faqs",
        "questionEn",
        faq.questionEn,
        `السؤال الشائع رقم ${i + 1}${quoted(faq.questionAr)}: السؤال بالإنجليزية (questionEn) ناقص`,
        `الأسئلة الشائعة ← سؤال رقم ${i + 1}`,
        faq.questionAr
      );
    }
    if (filled(faq.answerAr)) {
      check(
        `faqs[${i}].answerEn`,
        "faqs",
        "answerEn",
        faq.answerEn,
        `السؤال الشائع رقم ${i + 1}${quoted(faq.questionAr)}: الجواب بالإنجليزية (answerEn) ناقص`,
        `الأسئلة الشائعة ← سؤال رقم ${i + 1}`,
        faq.answerAr
      );
    }
  });

  // نموذج التقديم: عنوان كل حقل (labelEn) وخياراته الغنية (labelEn).
  // عناوين الخطوات/الأقسام لا مقابل إنجليزي لها في البنية (انظر limits).
  (service.formSchema || []).forEach((formStep, stepIndex) => {
    if (formStep.isActive === false) return;
    (formStep.sections || []).forEach((section) => {
      if (section.isActive === false) return;
      (section.fields || []).forEach((field) => {
        if (field.isActive === false) return;
        const fieldLocation =
          `نموذج التقديم ← خطوة رقم ${stepIndex + 1}${quoted(formStep.title)}` +
          ` ← قسم${quoted(section.title)} ← حقل${quoted(field.label)} (${field.key})`;
        check(
          `form.${field.key}.labelEn`,
          "formFields",
          "labelEn",
          field.labelEn,
          `حقل${quoted(field.label)} (${field.key}) في قسم${quoted(section.title)}: العنوان بالإنجليزية (labelEn) ناقص`,
          fieldLocation,
          field.label
        );
        (field.answerOptions || []).forEach((option, optionIndex) => {
          if (!filled(option.labelAr)) return;
          check(
            `form.${field.key}.answerOptions[${optionIndex}].labelEn`,
            "formOptions",
            "labelEn",
            option.labelEn,
            `خيار${quoted(option.labelAr)} في حقل${quoted(field.label)} (${field.key}): العنوان بالإنجليزية (labelEn) ناقص`,
            `${fieldLocation} ← خيار${quoted(option.labelAr)}`,
            option.labelAr
          );
        });
      });
    });
  });

  const warnings: string[] = [];
  if (!isBilingual && missing.length > 0) {
    warnings.push(
      mode === "ARABIC_ONLY"
        ? `تنبيه: لغة الخدمة «${serviceLanguage}» عربية فقط، ويوجد ${missing.length} بندًا ناقص الترجمة الإنجليزية؛ لن يمنع ذلك الإطلاق.`
        : `تنبيه: لغة الخدمة غير محددة كثنائية اللغة، ويوجد ${missing.length} بندًا ناقص الترجمة الإنجليزية؛ لن يمنع ذلك الإطلاق ما لم تُحدد اللغة ثنائية.`
    );
  }

  return {
    serviceLanguage,
    mode,
    isBilingual,
    complete: missing.length === 0,
    checkedCount,
    missing,
    warnings,
    limits: [...BILINGUAL_STRUCTURE_LIMITS],
  };
}

/** بنود قائمة اكتمال البطاقة الإنجليزية التي يغطيها هذا التقرير بتسمية أدق. */
const CHECKLIST_ENGLISH_LABELS = new Set([
  "اسم الخدمة بالإنجليزية",
  "الوصف المختصر بالإنجليزية",
  "الوصف التفصيلي بالإنجليزية",
]);

/**
 * يدمج موانع الإطلاق الحالية مع ناقص ثنائية اللغة دون تكرار:
 * للخدمة الثنائية يصبح كل ناقص مانعًا مسمى بموضعه، وللعربية فقط
 * لا يُضاف شيء (النقص تنبيه في التقرير فقط).
 */
export function mergeBilingualBlockers(
  baseBlockers: string[],
  report: BilingualCheckReport
): string[] {
  if (!report.isBilingual || report.missing.length === 0) return baseBlockers;
  return [
    ...baseBlockers.filter((label) => !CHECKLIST_ENGLISH_LABELS.has(label)),
    ...report.missing.map((item) => item.label),
  ];
}
