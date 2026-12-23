// تصدير/استيراد خدمة JSON بصيغة موثقة قابلة للاستيراد (وثيقة نما ص33–37).
// الصيغة: { format:"naama-dynamics-service", version:1, exportedAt, services:[...] }
// كل خدمة تحمل حقول البطاقة والنموذج وقواعد الأعمال والمسار بمراحله.
// الاستيراد يقبل أيضًا أسماء حقول وثيقة نما (Code/NameAr/ServiceAttachments...).
import type { ParsedService } from "./types";
import { ALL_BENEFICIARY_TYPES } from "./types";

export const TRANSFER_FORMAT = "naama-dynamics-service";
export const TRANSFER_VERSION = 1;

export interface ExportedWorkflow {
  code: string;
  nameAr: string;
  nameEn: string;
  description: string;
  stages: Array<Record<string, unknown>>;
}

export function exportServiceObject(
  s: ParsedService,
  workflow: ExportedWorkflow | null,
  parentCode: string
): Record<string, unknown> {
  const { id: _id, _count: _c, qualityChecklist: _q, launchedAt: _l, ...rest } = s;
  return {
    ...rest,
    parentServiceCode: parentCode || "",
    systemCode: s.system?.code || "",
    subGroupCode: s.subGroup?.code || "",
    workflow,
  };
}

export interface ImportError {
  field: string;
  message: string;
}
export interface ImportCandidate {
  index: number;
  data: Record<string, unknown>;
  errors: ImportError[];
  warnings: string[];
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const arr = (v: unknown) => (Array.isArray(v) ? v : []);

/** يحوّل كائن خدمة بصيغة وثيقة نما إلى صيغتنا إن لزم. */
function normalizeDocStyle(o: Record<string, unknown>): Record<string, unknown> {
  if (!("Code" in o) && !("NameAr" in o)) return o;
  return {
    code: o.Code,
    name: o.NameAr,
    nameEn: o.NameEn,
    description: o.ShortDescriptionAr ?? o.DescriptionAr,
    descriptionEn: o.ShortDescriptionEn ?? o.DescriptionEn,
    overview: o.DescriptionAr,
    overviewEn: o.DescriptionEn,
    classification: o.CategueryId ?? o.CategoryId ?? o.Classification,
    sectorName: o.SectorId ?? o.SectorName,
    parentServiceCode: o.ParentId ?? "",
    attachments: arr(o.ServiceAttachments).map((a) => {
      const x = (a ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: x.DescriptionAr ?? x.NameAr ?? x.descriptionAr,
        descriptionEn: x.DescriptionEn ?? x.NameEn ?? x.descriptionEn,
        sortOrder: x.SortOrder ?? x.sortOrder,
        isActive: x.IsActive ?? x.isActive,
        isRequired: x.IsRequired ?? x.isRequired,
      };
    }),
    termsDetails: arr(o.ServiceRequirments ?? o.ServiceRequirements).map((a) => {
      const x = (a ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: x.DescriptionAr ?? x.NameAr ?? x.descriptionAr,
        descriptionEn: x.DescriptionEn ?? x.NameEn ?? x.descriptionEn,
        sortOrder: x.SortOrder ?? x.sortOrder,
        link: x.Link ?? x.link,
        isActive: x.IsActive ?? x.isActive,
      };
    }),
    serviceSteps: arr(o.ServiceSteps).map((a) => {
      const x = (a ?? {}) as Record<string, unknown>;
      return {
        descriptionAr: x.DescriptionAr ?? x.NameAr ?? x.descriptionAr,
        descriptionEn: x.DescriptionEn ?? x.NameEn ?? x.descriptionEn,
        sortOrder: x.SortOrder ?? x.sortOrder,
        isActive: x.IsActive ?? x.isActive,
      };
    }),
    beneficiaryTypes: arr(o.ServiceBeneficiaries).map((b) =>
      typeof b === "string" ? b : str((b as Record<string, unknown>)?.Code ?? (b as Record<string, unknown>)?.code)
    ),
    serviceLanguage: arr(o.ServiceLanguage).map((b) =>
      typeof b === "string" ? b : str((b as Record<string, unknown>)?.NameAr ?? (b as Record<string, unknown>)?.code)
    ).join("، "),
  };
}

export function parseImportPayload(payload: unknown): { candidates: ImportCandidate[]; fatal?: string } {
  if (!payload || typeof payload !== "object")
    return { candidates: [], fatal: "الملف ليس كائن JSON صالحًا." };
  const root = payload as Record<string, unknown>;
  let list: unknown[];
  if (Array.isArray(root.services)) list = root.services;
  else if (root.service && typeof root.service === "object") list = [root.service];
  else if (root.code || root.Code || root.name || root.NameAr) list = [root];
  else return { candidates: [], fatal: "لا توجد خدمات في الملف. الصيغة المتوقعة: { format, version, services: [...] }." };
  if (list.length === 0) return { candidates: [], fatal: "قائمة الخدمات في الملف فارغة." };
  if (list.length > 100) return { candidates: [], fatal: "الحد الأقصى 100 خدمة في الملف الواحد." };

  const candidates = list.map((raw, index): ImportCandidate => {
    const errors: ImportError[] = [];
    const warnings: string[] = [];
    if (!raw || typeof raw !== "object") {
      return { index, data: {}, errors: [{ field: "service", message: "عنصر الخدمة ليس كائنًا." }], warnings };
    }
    const d = normalizeDocStyle(raw as Record<string, unknown>);
    const req = (field: string, label: string) => {
      if (!str(d[field]).trim()) errors.push({ field, message: `حقل «${label}» إلزامي وفارغ.` });
    };
    req("code", "كود الخدمة");
    req("name", "اسم الخدمة بالعربية");
    req("description", "الوصف المختصر");
    const code = str(d.code).trim();
    if (code && !/^[A-Za-z0-9._-]+$/.test(code))
      errors.push({ field: "code", message: "كود الخدمة يقبل حروفًا وأرقامًا و(._-) فقط." });
    for (const f of ["beneficiaryTypes", "tags", "tagsEn", "videoUrls", "serviceSteps", "attachments", "faqs", "termsDetails", "formSchema", "businessRules", "workflowSteps"]) {
      if (d[f] !== undefined && !Array.isArray(d[f]))
        errors.push({ field: f, message: `حقل «${f}» يجب أن يكون قائمة.` });
    }
    const badBeneficiary = arr(d.beneficiaryTypes).filter(
      (b) => !ALL_BENEFICIARY_TYPES.includes(b as never)
    );
    if (badBeneficiary.length)
      errors.push({ field: "beneficiaryTypes", message: `أنواع مستفيدين غير معروفة: ${badBeneficiary.join("، ")}.` });
    for (const [i, step] of arr(d.formSchema).entries()) {
      const st = step as Record<string, unknown>;
      if (!st || typeof st !== "object" || !Array.isArray(st.sections))
        errors.push({ field: `formSchema[${i}]`, message: `خطوة النموذج رقم ${i + 1} بلا أقسام صالحة.` });
    }
    if (d.workflow !== undefined && d.workflow !== null) {
      const w = d.workflow as Record<string, unknown>;
      if (typeof w !== "object" || !str(w.code).trim() || !Array.isArray(w.stages) || w.stages.length === 0)
        errors.push({ field: "workflow", message: "المسار المرفق يجب أن يحمل كودًا ومراحل." });
    }
    if (!arr(d.formSchema).length) warnings.push("لا نموذج تقديم في الملف؛ ستُستورد البطاقة فقط ويُصمم النموذج لاحقًا.");
    if (!d.workflow) warnings.push("لا مسار معالجة في الملف؛ ستُربط الخدمة بالمسار الافتراضي عند الحاجة.");
    return { index, data: d, errors, warnings };
  });
  return { candidates };
}

export function candidateSummary(c: ImportCandidate) {
  const d = c.data;
  return {
    index: c.index,
    code: str(d.code),
    name: str(d.name),
    nameEn: str(d.nameEn),
    sectorName: str(d.sectorName),
    classification: str(d.classification),
    formSteps: arr(d.formSchema).length,
    workflowCode: str((d.workflow as Record<string, unknown> | null)?.code),
    errors: c.errors,
    warnings: c.warnings,
  };
}
