import { evaluateBusinessRules } from "./rules-engine";
import { effectiveProcedureLink, isFieldInternal, sectionFillTiming } from "./procedure-link";
import { attachmentIdOf } from "./attachments";
import type { BeneficiaryType, BusinessRule, FormField, FormStep, StageFormField } from "./types";

// التحقق الخادمي من إلزامية الحقول (قرار أحمد 2026-12-22): الخادم يتحقق بنفسه
// عند التقديم وإعادة الإرسال واعتماد المرحلة، ويرفض الناقص بأسماء الحقول العربية.
// حفظ المسودة يبقى مسموحًا ناقصًا، فلا يُستدعى هذا التحقق عند حفظ المسودة.

function isEmptyValue(field: Pick<FormField, "type" | "allowMultipleCoords">, val: unknown): boolean {
  if (field.type === "checkbox") return val !== true;
  // المرفق الإلزامي يُحتسب بملف مرفوع فعليًا لا باسم ملف
  if (field.type === "file") return !attachmentIdOf(val);
  if (field.type === "map") {
    return field.allowMultipleCoords
      ? !(Array.isArray(val) && val.length > 0)
      : !(
          val &&
          typeof val === "object" &&
          typeof (val as { lat?: unknown }).lat === "number" &&
          typeof (val as { lng?: unknown }).lng === "number"
        );
  }
  return (
    val === undefined ||
    val === null ||
    (typeof val === "string" && val.trim() === "") ||
    (Array.isArray(val) && val.length === 0)
  );
}

/** أسماء الحقول الإلزامية الناقصة في نموذج المستفيد (تشمل المرفقات الإلزامية كحقول ملف). */
export function missingApplicantFields(
  formSchema: FormStep[],
  businessRules: BusinessRule[] | undefined,
  formData: Record<string, unknown>,
  applicantType?: BeneficiaryType,
  // عند إعادة إرسال طلب قديم تبقى مرفقاته القديمة بالاسم مقبولة كما قُدمت
  allowLegacyAttachments = false,
  // بوابة التحقق: عند التقديم تُستثنى أقسام «يُعبَّأ عند مرحلته»؛ وعند مرحلة
  // بعينها تُفحص أقسامها فقط (قرار 2026-12-22: الربط بوابة عند المرحلة)
  gate: { kind: "SUBMIT" | "STAGE"; stageCode?: string } = { kind: "SUBMIT" }
): string[] {
  const rules = evaluateBusinessRules(businessRules, formData || {}, applicantType);
  const missing: string[] = [];
  for (const step of formSchema || []) {
    if (rules.hiddenSteps.has(step.id)) continue;
    for (const sec of step.sections || []) {
      if (sec.isActive === false || rules.hiddenSections.has(sec.id)) continue;
      const requiredFields = (sec.fields || []).filter(
        (f) =>
          f.isActive !== false &&
          !f.hidden &&
          !isFieldInternal(sec, f) &&
          !rules.hiddenFields.has(f.key) &&
          (rules.requiredOverrides[f.key] ?? f.required) &&
          (gate.kind === "SUBMIT"
            ? sectionFillTiming(sec, f) === "ON_SUBMIT"
            : sectionFillTiming(sec, f) === "AT_STAGE" &&
              effectiveProcedureLink(sec, f)?.stageCode === gate.stageCode)
      );
      if (sec.isRepeatable) {
        const rows = Array.isArray(formData?.[sec.id])
          ? (formData[sec.id] as Array<Record<string, unknown>>)
          : [];
        if (requiredFields.length > 0 && rows.length === 0) {
          missing.push(`${sec.title} (سجل واحد على الأقل)`);
          continue;
        }
        for (const f of requiredFields) {
          if (rows.some((row) => isEmptyValue(f, row?.[f.key]))) missing.push(f.label);
        }
        continue;
      }
      for (const f of requiredFields) {
        const val = formData?.[f.key];
        if (allowLegacyAttachments && f.type === "file" && typeof val === "string" && val.trim()) continue;
        if (isEmptyValue(f, val)) missing.push(f.label);
      }
    }
  }
  return missing;
}

/** أسماء حقول نموذج المرحلة الإلزامية الناقصة. */
export function missingStageFields(
  stageFields: StageFormField[],
  values: Record<string, unknown>
): string[] {
  return (stageFields || [])
    .filter((f) => f.required && isEmptyValue(f as FormField, values?.[f.key]))
    .map((f) => f.label);
}

export function missingFieldsError(missing: string[]): string {
  return `بيانات إلزامية ناقصة: ${missing.map((m) => `«${m}»`).join("، ")}. يرجى استكمالها قبل المتابعة.`;
}

/** معرفات مرفقات الحقول الإلزامية للتحقق من وجودها فعليًا في قاعدة البيانات. */
export function requiredAttachmentIds(
  formSchema: FormStep[],
  businessRules: BusinessRule[] | undefined,
  formData: Record<string, unknown>,
  applicantType?: BeneficiaryType
): Array<{ label: string; attachmentId: string | null }> {
  const rules = evaluateBusinessRules(businessRules, formData || {}, applicantType);
  const out: Array<{ label: string; attachmentId: string | null }> = [];
  for (const step of formSchema || []) {
    if (rules.hiddenSteps.has(step.id)) continue;
    for (const sec of step.sections || []) {
      if (sec.isActive === false || rules.hiddenSections.has(sec.id)) continue;
      for (const f of sec.fields || []) {
        if (f.type !== "file" || f.isActive === false || f.hidden || isFieldInternal(sec, f) || sectionFillTiming(sec, f) !== "ON_SUBMIT" || rules.hiddenFields.has(f.key)) continue;
        if (!(rules.requiredOverrides[f.key] ?? f.required)) continue;
        if (sec.isRepeatable) {
          const rows = Array.isArray(formData?.[sec.id]) ? (formData[sec.id] as Array<Record<string, unknown>>) : [];
          for (const row of rows) out.push({ label: f.label, attachmentId: attachmentIdOf(row?.[f.key]) });
        } else {
          out.push({ label: f.label, attachmentId: attachmentIdOf(formData?.[f.key]) });
        }
      }
    }
  }
  return out;
}

/** كل معرفات المرفقات المذكورة في بيانات نموذج (لربطها بالطلب). */
export function collectAttachmentIds(data: Record<string, unknown>): string[] {
  const ids: string[] = [];
  const walk = (v: unknown) => {
    const id = attachmentIdOf(v);
    if (id) ids.push(id);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v as Record<string, unknown>).forEach(walk);
  };
  walk(data || {});
  return [...new Set(ids)];
}
