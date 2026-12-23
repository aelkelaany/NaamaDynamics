import type {
  BeneficiaryType,
  GeneralRuleItem,
  ServiceEligibilityConfig,
  ServiceFeeConfig,
  ServiceGeneralRuleBinding,
} from "./types";

// فئات قاعدة «أهلية المتقدم من حيث الجنسية والحالة» (الكود NATIONALITY للتوافق).
// المنطق بين الفئات المختارة «أو»: يكفي انطباق فئة واحدة على المتقدم.
export const NATIONALITY_OPTIONS: Array<{ code: string; label: string; beneficiaryLabel: string }> = [
  { code: "SA", label: "سعودي", beneficiaryLabel: "للسعوديين" },
  { code: "GCC", label: "مواطنو دول مجلس التعاون الخليجي (والسعودي داخل فيها)", beneficiaryLabel: "لمواطني دول مجلس التعاون الخليجي" },
  { code: "RESIDENT", label: "مقيم (إقامة نظامية سارية)", beneficiaryLabel: "للمقيمين بإقامة نظامية سارية" },
  { code: "VISITOR", label: "زائر (رقم حدود / جواز سفر)", beneficiaryLabel: "للزوار" },
  { code: "DISPLACED_TRIBES", label: "من القبائل النازحة", beneficiaryLabel: "من القبائل النازحة" },
];

export interface ApplicantCategoryProfile {
  nationalityCode?: string;
  iqamaValid?: boolean;
}

// هل تنطبق فئة مختارة على المتقدم؟ السعودي داخل في الخليجيين،
// والمقيم لا ينطبق إلا بإقامة سارية، والقبائل النازحة فئة كغيرها:
// من تعيده بيانات الهوية بها ينطبق مباشرة. مصدر بيانات الفئة في
// الإنتاج سؤال تكامل موثق، لا آلية بديلة داخل المنصة.
export function applicantMatchesCategory(
  profile: ApplicantCategoryProfile,
  category: string
): boolean {
  const actual = profile.nationalityCode || "";
  if (category === "SA") return actual === "SA";
  if (category === "GCC") return actual === "GCC" || actual === "SA";
  if (category === "RESIDENT") return actual === "RESIDENT" && profile.iqamaValid !== false;
  if (category === "VISITOR") return actual === "VISITOR";
  if (category === "DISPLACED_TRIBES") return actual === "DISPLACED_TRIBES";
  return false;
}

// منع حفظ وضع «تحديد فئات معينة» فارغًا أو بفئات غير معروفة (واجهة وخادم).
export function validateNationalityBindings(config: unknown): string | null {
  const rules = (config as { generalRules?: Array<Record<string, unknown>> })?.generalRules || [];
  for (const b of rules) {
    if (b.ruleCode !== "NATIONALITY" || !b.enabled) continue;
    if (b.nationalityMode === "SPECIFIC") {
      const allowed = Array.isArray(b.allowedNationalities) ? b.allowedNationalities : [];
      if (allowed.length === 0)
        return "قاعدة أهلية المتقدم من حيث الجنسية والحالة: وضع «تحديد فئات معينة» لا يُحفظ دون اختيار فئة واحدة على الأقل.";
      const known = new Set(NATIONALITY_OPTIONS.map((n) => n.code));
      const bad = allowed.filter((c) => !known.has(String(c)));
      if (bad.length) return `فئات جنسية وحالة غير معروفة: ${bad.join("، ")}`;
    }
  }
  return null;
}

export const COMMON_ISIC_PRESETS: Array<{ code: string; label: string }> = [
  { code: "0141", label: "0141 - تربية الأبقار والماشية" },
  { code: "0146", label: "0146 - تربية الدواجن وإنتاج البيض" },
  { code: "0161", label: "0161 - الأنشطة الداعمة للإنتاج الزراعي" },
  { code: "22003", label: "22003 - جمع وتقطيع المخلفات الشجرية" },
  { code: "712041", label: "712041 - اختبار وقياس المؤشرات البيئية" },
  { code: "7500", label: "7500 - الأنشطة البيطرية" },
];

// نص الفئات للمستفيد بمنطق «أو»: «للسعوديين أو من القبائل النازحة».
// الاختيار الفارغ خطأ إعداد لا يعني الجميع، فيظهر كما هو حتى يُصحح.
export function nationalityCodesToLabel(codes?: string[]): string {
  if (!codes || codes.length === 0) return "فئات غير محددة بعد (خطأ إعداد)";
  return codes
    .map((c) => NATIONALITY_OPTIONS.find((n) => n.code === c)?.beneficiaryLabel || c)
    .join(" أو ");
}

export function ruleAppliesToBeneficiary(
  rule: Pick<GeneralRuleItem, "beneficiaryScope" | "allowedBeneficiaries">,
  beneficiaryType: BeneficiaryType
): boolean {
  if (Array.isArray(rule.allowedBeneficiaries) && rule.allowedBeneficiaries.length > 0) {
    return rule.allowedBeneficiaries.includes(beneficiaryType);
  }
  if (rule.beneficiaryScope === "ALL") return true;
  if (rule.beneficiaryScope === "INDIVIDUAL") return beneficiaryType === "INDIVIDUAL";
  if (rule.beneficiaryScope === "BUSINESS") return beneficiaryType === "BUSINESS";
  return true;
}

export function formatRuleConditionText(
  rule: GeneralRuleItem,
  binding: ServiceGeneralRuleBinding | undefined,
  beneficiaryType: BeneficiaryType
): string {
  if (binding?.customConditionAr?.trim()) {
    return binding.customConditionAr.trim();
  }

  const perTypeTemplate = rule.typeConfigs?.[beneficiaryType]?.conditionAr;
  const legacyTemplate =
    beneficiaryType === "BUSINESS"
      ? rule.businessConditionAr || rule.individualConditionAr
      : rule.individualConditionAr || rule.businessConditionAr;
  const template = perTypeTemplate || legacyTemplate;

  if (!template) return rule.nameAr;

  const minAge =
    binding?.minAge ??
    (typeof rule.defaultParams?.minAge === "number"
      ? rule.defaultParams.minAge
      : 18);

  const natMode =
    binding?.nationalityMode ??
    (typeof rule.defaultParams?.nationalityMode === "string"
      ? rule.defaultParams.nationalityMode
      : "ALL");

  const allowedNats =
    natMode === "ALL"
      ? "لجميع الجنسيات والحالات (لا يشترط فئة محددة)"
      : nationalityCodesToLabel(binding?.allowedNationalities);

  const isicText =
    binding?.allowedIsicCodes && binding.allowedIsicCodes.length > 0
      ? binding.allowedIsicCodes.join("، ")
      : "النشاط المحدد للخدمة";

  const allowConcurrent = Boolean(binding?.allowConcurrentInProgress);
  const concurrentPolicyText = allowConcurrent
    ? "يُسمح بتسجيل طلب جديد حتى مع وجود طلب آخر قيد المعالجة على نفس الخدمة."
    : "عدم وجود طلب قائم قيد المعالجة على نفس الخدمة (لا يُسمح بتكرار الطلب قبل البت في الطلب الحالي).";

  const allowDrafts = Boolean(binding?.allowMultipleDrafts);
  const draftPolicyText = allowDrafts
    ? "يُسمح بتسجيل وحفظ أكثر من مسودة لنفس الخدمة."
    : "يُسمح بحفظ مسودة واحدة فقط لنفس الخدمة في الوقت نفسه.";

  const draftExpireDays = Math.max(1, Number(binding?.draftExpireDays ?? 30) || 30);
  const notifyBefore = binding?.notifyBeforeDraftDelete !== false;
  const notifyDays = Math.max(
    1,
    Math.min(
      Math.max(1, draftExpireDays - 1),
      Number(binding?.notifyBeforeDraftDeleteDays ?? 3) || 3
    )
  );
  const draftExpirationPolicyText = notifyBefore && draftExpireDays > 1
    ? `تُحذف الطلبات المسودة تلقائياً إذا تجاوزت ${draftExpireDays} يوماً، مع إرسال تنبيه للمستفيد قبل الحذف بـ ${notifyDays} يوم.`
    : `تُحذف الطلبات المسودة تلقائياً إذا تجاوزت ${draftExpireDays} يوماً (بدون إرسال تنبيه مسبق).`;

  return template
    .replace(/\{\{minAge\}\}/g, String(minAge))
    .replace(/\{\{nationalities\}\}/g, allowedNats)
    .replace(/\{\{isicCodes\}\}/g, isicText)
    .replace(/\{\{concurrentPolicyText\}\}/g, concurrentPolicyText)
    .replace(/\{\{draftPolicyText\}\}/g, draftPolicyText)
    .replace(/\{\{draftExpirationPolicyText\}\}/g, draftExpirationPolicyText);
}

export function buildServiceConditionLines(
  config: ServiceEligibilityConfig | undefined,
  allRules: GeneralRuleItem[],
  beneficiaryType: BeneficiaryType,
  allServices: Array<{ id: string; name: string }> = []
): string[] {
  if (!config) return [];
  const lines: string[] = [];

  for (const binding of config.generalRules || []) {
    if (!binding.enabled) continue;
    const rule = allRules.find((r) => r.code === binding.ruleCode && r.isActive);
    if (!rule) continue;
    if (!ruleAppliesToBeneficiary(rule, beneficiaryType)) continue;
    if (
      rule.code === "CR_ACTIVITY" &&
      binding.requireCrActivity === false
    ) {
      continue;
    }
    if (
      rule.code === "NATIONALITY" &&
      binding.nationalityMode === "ALL"
    ) {
      lines.push("التقديم متاح لجميع الجنسيات والحالات (لا يشترط فئة محددة).");
      continue;
    }
    lines.push(formatRuleConditionText(rule, binding, beneficiaryType));
  }

  if (
    config.prerequisiteService?.enabled &&
    config.prerequisiteService.requiredServiceIds.length > 0
  ) {
    if (config.prerequisiteService.customConditionAr?.trim()) {
      lines.push(config.prerequisiteService.customConditionAr.trim());
    } else {
      const names = config.prerequisiteService.requiredServiceIds
        .map((id) => allServices.find((s) => s.id === id)?.name || id)
        .join(config.prerequisiteService.matchMode === "ALL" ? " و " : " أو ");
      lines.push(`يشترط وجود ترخيص ساري مسبق لخدمة: ${names}.`);
    }
  }

  if (config.serviceFee?.enabled) {
    const timingLabel =
      config.serviceFee.paymentTiming === "PAY_BEFORE_SUBMIT"
        ? "يجب سداد الرسوم قبل إرسال الطلب"
        : "يُسمح بإرسال الطلب ثم سداد الرسوم لاحقاً عبر سداد";
    lines.push(
      `الرسوم (${SERVICE_FEE_MODE_LABELS[config.serviceFee.mode] || config.serviceFee.mode}): ${timingLabel}.`
    );
  }

  return lines;
}

export const SERVICE_FEE_MODE_LABELS: Record<ServiceFeeConfig["mode"], string> = {
  FIXED: "مبلغ ثابت",
  FIELD_VALUE: "معتمد على حقل في الشاشة",
  LOOKUP_TABLE: "معتمد على جدول ترميز",
  API: "احتساب آلي عبر API",
};

export const SERVICE_PAYMENT_TIMING_LABELS: Record<
  ServiceFeeConfig["paymentTiming"],
  string
> = {
  PAY_AFTER_SUBMIT: "يرسل الطلب أولاً ثم يسدد الرسوم",
  PAY_BEFORE_SUBMIT: "لا يرسل الطلب إلا بعد السداد",
};

export function isPaidServiceFees(feesText?: string | null): boolean {
  const clean = (feesText || "").trim().toLowerCase();
  if (!clean) return false;
  if (
    clean === "مجاناً" ||
    clean === "مجاني" ||
    clean === "مجانا" ||
    clean === "free" ||
    clean === "0" ||
    clean === "0 ريال" ||
    clean === "0 ر.س"
  ) {
    return false;
  }
  return true;
}

export interface ComputedFeeResult {
  isPaid: boolean;
  enabled: boolean;
  amount: number;
  currency: string;
  mode: ServiceFeeConfig["mode"];
  paymentTiming: ServiceFeeConfig["paymentTiming"];
  breakdown: string;
  sourceLabel: string;
}

export function computeServiceFeeLocally(
  feeConfig: ServiceFeeConfig | undefined,
  formData: Record<string, unknown> = {},
  feesText?: string | null
): ComputedFeeResult {
  const isPaid = isPaidServiceFees(feesText) || Boolean(feeConfig?.enabled);
  const currency = feeConfig?.currency || "SAR";
  const paymentTiming: ServiceFeeConfig["paymentTiming"] =
    feeConfig?.paymentTiming === "PAY_BEFORE_SUBMIT"
      ? "PAY_BEFORE_SUBMIT"
      : "PAY_AFTER_SUBMIT";

  if (!feeConfig || !feeConfig.enabled || !isPaid) {
    return {
      isPaid: isPaidServiceFees(feesText),
      enabled: Boolean(feeConfig?.enabled),
      amount: 0,
      currency,
      mode: feeConfig?.mode || "FIXED",
      paymentTiming,
      breakdown: "الخدمة مجانية أو لم يتم تفعيل قواعد احتساب الرسوم.",
      sourceLabel: SERVICE_FEE_MODE_LABELS[feeConfig?.mode || "FIXED"],
    };
  }

  const mode = feeConfig.mode;
  const fallback = Number(feeConfig.defaultAmount ?? 0) || 0;

  if (mode === "FIXED") {
    const amount = Math.max(0, Number(feeConfig.fixedAmount ?? 0) || 0);
    return {
      isPaid: true,
      enabled: true,
      amount,
      currency,
      mode,
      paymentTiming,
      breakdown: `رسوم ثابتة للخدمة (${amount} ر.س).`,
      sourceLabel: SERVICE_FEE_MODE_LABELS.FIXED,
    };
  }

  if (mode === "FIELD_VALUE") {
    const key = (feeConfig.sourceFieldKey || "").trim();
    const rawVal = key ? formData[key] : undefined;
    const strVal = rawVal === undefined || rawVal === null ? "" : String(rawVal).trim();
    const inputMode = feeConfig.fieldInputMode || "MAP";

    if (inputMode === "DIRECT_NUMBER") {
      const numVal = Number(rawVal);
      const amount = Number.isFinite(numVal) && numVal >= 0 ? numVal : fallback;
      return {
        isPaid: true,
        enabled: true,
        amount,
        currency,
        mode,
        paymentTiming,
        breakdown: key
          ? `تم أخذ المبلغ مباشرة من الحقل (${key}) = ${amount} ر.س.`
          : `لم يتم تحديد حقل المصدر بعد (القيمة الافتراضية: ${amount} ر.س).`,
        sourceLabel: SERVICE_FEE_MODE_LABELS.FIELD_VALUE,
      };
    }

    if (inputMode === "UNIT_RATE") {
      const numVal = Number(rawVal);
      const rate = Number(feeConfig.unitRate ?? 0) || 0;
      const qty = Number.isFinite(numVal) && numVal >= 0 ? numVal : 0;
      const amount = Math.round(qty * rate * 100) / 100;
      return {
        isPaid: true,
        enabled: true,
        amount,
        currency,
        mode,
        paymentTiming,
        breakdown: `العدد (${qty}) × سعر الوحدة (${rate} ر.س) = ${amount} ر.س.`,
        sourceLabel: SERVICE_FEE_MODE_LABELS.FIELD_VALUE,
      };
    }

    const entries = feeConfig.fieldValueMap || [];
    const matched = entries.find(
      (e) =>
        e.value.trim() === strVal ||
        (e.label && e.label.trim() === strVal)
    );
    const amount = matched ? Math.max(0, Number(matched.amount) || 0) : fallback;
    return {
      isPaid: true,
      enabled: true,
      amount,
      currency,
      mode,
      paymentTiming,
      breakdown: matched
        ? `حسب الاختيار (${matched.label || matched.value}) = ${amount} ر.س.`
        : strVal
          ? `القيمة (${strVal}) غير مدرجة في الجدول — تم تطبيق المبلغ الافتراضي (${amount} ر.س).`
          : `لم يتم اختيار قيمة في الحقل (${key || "—"}) — المبلغ الافتراضي (${amount} ر.س).`,
      sourceLabel: SERVICE_FEE_MODE_LABELS.FIELD_VALUE,
    };
  }

  if (mode === "LOOKUP_TABLE") {
    const key = (feeConfig.lookupFieldKey || "").trim();
    const rawVal = key ? formData[key] : undefined;
    const strVal = rawVal === undefined || rawVal === null ? "" : String(rawVal).trim();
    const map = feeConfig.lookupAmountMap || {};
    const hasExact = strVal && Object.prototype.hasOwnProperty.call(map, strVal);
    const amount = hasExact ? Math.max(0, Number(map[strVal]) || 0) : fallback;
    return {
      isPaid: true,
      enabled: true,
      amount,
      currency,
      mode,
      paymentTiming,
      breakdown: hasExact
        ? `حسب بند جدول الترميز (${strVal}) = ${amount} ر.س.`
        : `المبلغ الافتراضي لجدول الترميز (${feeConfig.lookupTableCode || "—"}) = ${amount} ر.س.`,
      sourceLabel: SERVICE_FEE_MODE_LABELS.LOOKUP_TABLE,
    };
  }

  // API mode must be resolved on the server via calculateServiceFee()
  return {
    isPaid: true,
    enabled: true,
    amount: fallback,
    currency,
    mode,
    paymentTiming,
    breakdown: "يتم احتساب المبلغ آلياً عبر نقطة التكامل (API).",
    sourceLabel: SERVICE_FEE_MODE_LABELS.API,
  };
}

