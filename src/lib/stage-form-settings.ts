export interface StageFormSettings {
  filler: "EMPLOYEE" | "BENEFICIARY";
  audience: "APPLICANT" | "INTERNAL";
  fillTiming: "ON_SUBMIT" | "AT_STAGE";
  actionCode?: string;
  formType: "STAGE" | "PROCEDURE" | "BOTH";
}
export function defaultStageFormSettings(actorType?: string | null): StageFormSettings {
  const ben = actorType === "APPLICANT" || actorType === "BENEFICIARY";
  return { filler: ben ? "BENEFICIARY" : "EMPLOYEE", audience: ben ? "APPLICANT" : "INTERNAL", fillTiming: "AT_STAGE", formType: "BOTH" };
}
export function parseStageFormSettings(raw?: string | null, actorType?: string | null): StageFormSettings {
  const d = defaultStageFormSettings(actorType);
  try {
    const p = typeof raw === "string" ? JSON.parse(raw || "{}") : raw;
    if (!p || typeof p !== "object") return d;
    return {
      filler: p.filler === "BENEFICIARY" || p.filler === "EMPLOYEE" ? p.filler : d.filler,
      audience: p.audience === "APPLICANT" || p.audience === "INTERNAL" ? p.audience : d.audience,
      fillTiming: p.fillTiming === "ON_SUBMIT" || p.fillTiming === "AT_STAGE" ? p.fillTiming : d.fillTiming,
      actionCode: typeof p.actionCode === "string" && p.actionCode ? p.actionCode : undefined,
      formType: ["STAGE","PROCEDURE","BOTH"].includes(p.formType) ? p.formType : d.formType,
    };
  } catch { return d; }
}
export function validateStageFormSettings(v: unknown): StageFormSettings | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  if (!["EMPLOYEE","BENEFICIARY"].includes(String(p.filler))) return null;
  if (!["APPLICANT","INTERNAL"].includes(String(p.audience))) return null;
  if (!["ON_SUBMIT","AT_STAGE"].includes(String(p.fillTiming))) return null;
  if (p.formType !== undefined && !["STAGE","PROCEDURE","BOTH"].includes(String(p.formType))) return null;
  return { filler: p.filler as never, audience: p.audience as never, fillTiming: p.fillTiming as never,
    actionCode: typeof p.actionCode === "string" && p.actionCode ? p.actionCode : undefined, formType: (p.formType as never) || "BOTH" };
}
