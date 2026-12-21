/**
 * Determines whether a workflow stage belongs to the direct forward path
 * (happy path from start to completion), excluding return-to-beneficiary,
 * rejection, hold, or cancellation exception stages.
 */
export function isForwardWorkflowStage(stage: {
  code?: string | null;
  nameAr?: string | null;
  name?: string | null;
  actorType?: string | null;
  isStart?: boolean;
}): boolean {
  const actor = (stage.actorType || "").toUpperCase();
  if ((actor === "BENEFICIARY" || actor === "APPLICANT") && !stage.isStart) {
    return false;
  }

  const code = (stage.code || "").toLowerCase();
  if (
    code.includes("return") ||
    code.includes("reject") ||
    code.includes("hold") ||
    code.includes("cancel")
  ) {
    return false;
  }

  const name = stage.nameAr || stage.name || "";
  if (
    name.includes("معاد") ||
    name.includes("مُعاد") ||
    name.includes("إرجاع") ||
    name.includes("ارجاع") ||
    name.includes("معلق") ||
    name.includes("مرفوض") ||
    name.includes("رفض")
  ) {
    return false;
  }

  return true;
}

export interface WorkflowStageLike {
  code: string;
  nameAr: string;
  actorType?: string | null;
  isStart?: boolean;
  isEnd?: boolean;
  order?: number;
  transitions?: Array<{
    actionCode: string;
    toStageCode: string;
    isActive?: boolean;
    order?: number;
  }>;
}

export function isBeneficiaryActor(actorType?: string | null): boolean {
  const actor = (actorType || "").toUpperCase();
  return actor === "BENEFICIARY" || actor === "APPLICANT";
}

/**
 * مرحلة بداية المسار عند المستفيد (إدخال الطلب: تقديم / حفظ مسودة / إلغاء).
 * المسارات القديمة التي تبدأ بمرحلة موظف لا تُكسر: ترجع null ويبقى سلوكها كما هو.
 */
export function beneficiaryEntryStage<T extends WorkflowStageLike>(stages: T[]): T | null {
  return stages.find((s) => s.isStart && isBeneficiaryActor(s.actorType)) || null;
}

/**
 * المرحلة التي يصلها الطلب بعد تقديم المستفيد:
 * إن كانت البداية عند المستفيد، نتبع إجراء «تقديم الطلب» لأول مرحلة داخلية؛
 * وإن كانت البداية مرحلة موظف (مسار قديم) يبقى الطلب عندها كما كان.
 */
export function submitTargetStage<T extends WorkflowStageLike>(stages: T[]): T | null {
  const entry = beneficiaryEntryStage(stages);
  if (!entry) {
    return stages.find((s) => s.isStart) || stages[0] || null;
  }
  const transitions = [...(entry.transitions || [])]
    .filter((t) => t.isActive !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const submit =
    transitions.find((t) => t.actionCode.toUpperCase() === "SUBMIT") ||
    transitions.find(
      (t) =>
        t.toStageCode !== entry.code &&
        !t.actionCode.toUpperCase().includes("CANCEL") &&
        !t.actionCode.toUpperCase().includes("DRAFT")
    );
  const target = submit ? stages.find((s) => s.code === submit.toStageCode) : null;
  return (
    target ||
    stages.find((s) => (s.actorType || "").toUpperCase() === "EMPLOYEE_GROUP") ||
    entry
  );
}
