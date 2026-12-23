import type { FormField, FormSection, FormStep, ProcedureLink, SectionFillTiming } from "./types";

/** خطوات يضيفها معالج التقديم تلقائيًا؛ لا تُنشأ في محرر النموذج حتى لا تتكرر. */
export const BUILT_IN_WIZARD_STEP_TITLES = [
  "اتفاقية الاستخدام",
  "البيانات المسترجعة",
  "مراجعة الطلب",
] as const;

export function isBuiltInWizardStepTitle(title: string): boolean {
  return (BUILT_IN_WIZARD_STEP_TITLES as readonly string[]).includes(title.trim());
}

export interface ProcedureStageOption {
  code: string;
  nameAr: string;
  transitions?: Array<{ actionCode: string; actionNameAr: string }>;
}

/** نص بسيط يوضح نوع نموذج القسم: مع الطلب، أم مرتبط بإجراء. */
export function isInternalSection(section: Pick<FormSection, "audience">): boolean {
  return section.audience === "INTERNAL";
}

export function sectionAudienceLabel(section: Pick<FormSection, "audience">): string {
  return isInternalSection(section)
    ? "إجراء داخلي (لا يظهر لمقدم الطلب)"
    : "يظهر لمقدم الطلب";
}

export function procedureLinkLabel(section: Pick<FormSection, "procedureLink">): string {
  const link = section.procedureLink;
  if (!link || link.mode !== "PROCEDURE") return "نموذج مع الطلب (غير مرتبط بإجراء)";
  const stage = link.stageNameAr || link.stageCode || "";
  const action = link.actionNameAr ? ` — قرار: ${link.actionNameAr}` : "";
  return `نموذج مرتبط بإجراء: ${stage}${action}`;
}

/**
 * تحقق خادمي من ربط أقسام النموذج بالإجراء.
 * الأقسام بلا ربط أو «مع الطلب» تمر كما هي (توافق مع الخدمات القديمة).
 * القسم المرتبط بإجراء يجب أن يشير لمرحلة موجودة فعلًا في مسار الخدمة،
 * وإن ذُكر قرار فيجب أن يكون من قرارات تلك المرحلة.
 * يعيد رسالة الخطأ أو null عند السلامة.
 */
export function validateProcedureLinks(
  formSchema: unknown,
  stages: ProcedureStageOption[]
): string | null {
  if (!Array.isArray(formSchema)) return null;
  for (const step of formSchema as FormStep[]) {
    if (step && typeof step.title === "string" && isBuiltInWizardStepTitle(step.title)) {
      return `الخطوة «${step.title.trim()}» خطوة جاهزة تضيفها المنصة تلقائيًا في معالج التقديم، فلا تُنشأ في محرر النموذج حتى لا تتكرر.`;
    }
    for (const section of step?.sections || []) {
      if (
        section?.audience !== undefined &&
        section.audience !== "APPLICANT" &&
        section.audience !== "INTERNAL"
      ) {
        return `القسم «${section.title}» له ظهور غير صالح (${String(section.audience)}). اختر: يظهر لمقدم الطلب، أو إجراء داخلي.`;
      }
      if (section?.fillTiming !== undefined && !["ON_SUBMIT", "AT_STAGE"].includes(section.fillTiming)) {
        return `القسم «${section.title}» له توقيت تعبئة غير صالح. اختر: يُعبَّأ عند التقديم، أو عند مرحلته.`;
      }
      for (const field of section?.fields || []) {
        if (field?.audienceOverride !== undefined && !["APPLICANT", "INTERNAL"].includes(field.audienceOverride)) {
          return `الحقل «${field.label}» له تجاوز ظهور غير صالح.`;
        }
        const fl = field?.procedureLinkOverride;
        if (fl?.mode === "PROCEDURE" && !stages.find((st) => st.code === fl.stageCode)) {
          return `الحقل «${field.label}» مرتبط بإجراء غير موجود في مسار الخدمة (${fl.stageCode || "بدون مرحلة"}).`;
        }
      }
      const link: ProcedureLink | undefined = section?.procedureLink;
      if (!link || link.mode !== "PROCEDURE") continue;
      const stage = stages.find((s) => s.code === link.stageCode);
      if (!stage) {
        return `القسم «${section.title}» مرتبط بإجراء غير موجود في مسار الخدمة (${link.stageCode || "بدون مرحلة"}). اختر مرحلة من مراحل مسار الخدمة أو اجعل النموذج مع الطلب.`;
      }
      if (link.actionCode) {
        const ok = (stage.transitions || []).some((t) => t.actionCode === link.actionCode);
        if (!ok) {
          return `القسم «${section.title}» مرتبط بقرار غير موجود في مرحلة «${stage.nameAr}» (${link.actionCode}).`;
        }
      }
    }
  }
  return null;
}

/** الظهور الفعلي للحقل: تجاوز الحقل إن وُجد، وإلا إعداد قسمه (قرار 2026-12-22). */
export function effectiveAudience(section: FormSection, field?: FormField): "APPLICANT" | "INTERNAL" {
  return field?.audienceOverride || section.audience || "APPLICANT";
}
export function isFieldInternal(section: FormSection, field?: FormField): boolean {
  return effectiveAudience(section, field) === "INTERNAL";
}
/** ربط الحقل الفعلي بالإجراء: تجاوز الحقل إن وُجد، وإلا ربط قسمه. */
export function effectiveProcedureLink(section: FormSection, field?: FormField): ProcedureLink | undefined {
  return field?.procedureLinkOverride || section.procedureLink;
}
/** توقيت تعبئة القسم: عند مرحلته فقط إن اختير صراحة لقسم مرتبط بإجراء، وإلا عند التقديم. */
export function sectionFillTiming(section: FormSection, field?: FormField): SectionFillTiming {
  const t = field?.fillTimingOverride || section.fillTiming;
  return t === "AT_STAGE" && effectiveProcedureLink(section, field)?.mode === "PROCEDURE"
    ? "AT_STAGE"
    : "ON_SUBMIT";
}
export function fillTimingLabel(section: FormSection): string {
  return sectionFillTiming(section) === "AT_STAGE" ? "يُعبَّأ عند مرحلته" : "يُعبَّأ عند التقديم";
}

/**
 * شريط تقدم المستفيد (قرار 2026-12-22): مرحلة إدخال الطلب تظهر باسم
 * «تقديم الطلب» — حالية في المسودة ومكتملة بعد التقديم — والمراحل الداخلية مخفية.
 */
export function beneficiaryProgress(
  status: string,
  beneficiaryStatus?: string | null
): Array<{ label: string; state: "done" | "current" | "upcoming" }> {
  const draft = status === "DRAFT" || beneficiaryStatus === "DRAFT";
  const finished = ["COMPLETED", "REJECTED", "CANCELLED"].includes(status);
  const outcome =
    status === "COMPLETED" ? "اكتمل الطلب" : status === "REJECTED" ? "انتهى الطلب" : status === "CANCELLED" ? "أُلغي الطلب" : "اكتمال الطلب";
  return [
    { label: "تقديم الطلب", state: draft ? "current" : "done" },
    { label: "معالجة الطلب", state: draft ? "upcoming" : finished ? "done" : "current" },
    { label: outcome, state: finished ? "done" : "upcoming" },
  ];
}
