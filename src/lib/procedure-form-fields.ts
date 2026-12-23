import { parseStageFormSettings } from "./stage-form-settings";

export interface ProcedureFieldView {
  key: string;
  label: string;
  type: string;
  required: boolean;
  /** مصدر الحقل كما يراه المعدّ: مرحلة سابقة، أو قسم خدمة مرتبط، أو الطلب/التحقق */
  source: string;
  readOnly?: boolean;
}

interface StageLike {
  code: string;
  nameAr: string;
  actorType?: string;
  stageFormSchema?: string | null;
  stageFormSettings?: string | null;
  transitions?: Array<{ actionCode: string; toStageCode: string }>;
}
interface ServiceLike {
  name: string;
  formSchema?: string | null;
}

function parseArray(raw?: string | null): any[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/**
 * حقول النموذج المرتبط بإجراء لمرحلة ما، لعرضها في إعدادها قراءةً فقط:
 * 1) حقول أقسام نموذج الخدمة المرتبطة بإجراءات هذه المرحلة.
 * 2) حقول نماذج المراحل السابقة المرتبطة بإجراء (مرحلة/إجراء/الاثنان)
 *    التي تصل هذه المرحلة متراكمة عبر الانتقالات، بلا تكرار.
 * قاعدة عامة لكل المسارات، لا خاصة بمثال.
 */
export function procedureFieldsForStage(
  stages: StageLike[],
  services: ServiceLike[],
  stageCode: string
): ProcedureFieldView[] {
  const out: ProcedureFieldView[] = [];
  const seen = new Set<string>();
  const push = (f: ProcedureFieldView) => {
    if (!f.key || seen.has(f.key)) return;
    seen.add(f.key);
    out.push(f);
  };

  for (const svc of services || []) {
    for (const step of parseArray(svc.formSchema)) {
      for (const sec of step?.sections || []) {
        if (sec?.procedureLink?.mode !== "PROCEDURE" || sec.procedureLink.stageCode !== stageCode) continue;
        for (const fld of sec.fields || []) {
          push({
            key: fld.key,
            label: fld.label || fld.key,
            type: fld.type || "text",
            required: Boolean(fld.required),
            source: `من قسم «${sec.title || sec.id}» في خدمة «${svc.name}» المرتبط بإجراء هذه المرحلة`,
            readOnly: true,
          });
        }
      }
    }
  }

  // المراحل السابقة عبر الانتقالات (الأقرب أولًا)، مع منع الدورات
  const byCode = new Map(stages.map((s) => [s.code, s]));
  const visited = new Set<string>([stageCode]);
  let frontier = [stageCode];
  while (frontier.length) {
    const preds = stages.filter(
      (s) => !visited.has(s.code) && (s.transitions || []).some((t) => frontier.includes(t.toStageCode))
    );
    for (const pred of preds) {
      visited.add(pred.code);
      const settings = parseStageFormSettings(pred.stageFormSettings, pred.actorType);
      if (settings.formType === "STAGE") continue;
      for (const fld of parseArray(pred.stageFormSchema)) {
        push({
          key: fld.key,
          label: fld.label || fld.key,
          type: fld.type || "text",
          required: Boolean(fld.required),
          source: fld.readOnly
            ? `من الطلب/التحقق — قراءة فقط، ويُثبَّت في مرحلة «${pred.nameAr}»`
            : `يُعبَّأ في مرحلة «${pred.nameAr}» ويصل هذه المرحلة متراكمًا للقراءة فقط`,
          readOnly: true,
        });
      }
    }
    frontier = preds.map((s) => s.code);
    if (!byCode.size) break;
  }
  return out;
}

/** هل تحمل الحقول معاينة خطاب التأييد (حقول استكمال الخطاب)؟ */
export function hasLetterPreview(fields: ProcedureFieldView[]): boolean {
  const keys = new Set(fields.map((f) => f.key));
  return ["projectName", "projectLocation", "addresseeTitle", "recommendation"].every((k) => keys.has(k));
}
