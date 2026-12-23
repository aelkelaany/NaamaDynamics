// إعدادات قالب الخطاب (قرار أحمد 2026-12-22): تُحفظ مع الخدمة،
// والقيم الافتراضية هي قالب خطاب تأييد التعاونيات الحالي حرفيًا.
export interface LetterTemplateSettings {
  title: string;
  headerOrg: string;
  body: string;
  signerTitle: string;
  showSeal: boolean;
  showQr: boolean;
  showCertText: boolean;
  certText: string;
  numberPrefix: string;
  sequenceDigits: number;
}

export const DEFAULT_LETTER_TEMPLATE: LetterTemplateSettings = {
  title: "خطاب تأييد تمويل",
  headerOrg: "وزارة البيئة والمياه والزراعة — منصة نما",
  body: "تؤيد وزارة البيئة والمياه والزراعة تمويل مشروع «{{projectName}}» الواقع في {{projectLocation}}، والعائد للتعاونية الزراعية «{{coopName}}» المسجلة برقم {{registrationNumber}}، وذلك بناءً على الطلب رقم {{requestNumber}}، وبموجب ترخيص المشروع التشغيلي رقم {{licenseNumber}} وتاريخه {{licenseDate}}. ونأمل من جهتكم دراسة تمويل المشروع وفق إجراءاتكم المعتمدة.",
  signerTitle: "وكيل الوزارة للزراعة",
  showSeal: true,
  showQr: true,
  showCertText: true,
  certText:
    "هذا الخطاب مصدق رقميًا من أنظمة وزارة البيئة والمياه والزراعة، ولا يحتاج إلى طباعة للتأكد من صحته، قم بمسح شعار الاستجابة السريع.",
  numberPrefix: "",
  sequenceDigits: 6,
};

export const LETTER_VARIABLES: Array<{ key: string; label: string }> = [
  { key: "projectName", label: "اسم المشروع" },
  { key: "projectLocation", label: "موقع المشروع" },
  { key: "licenseNumber", label: "رقم الترخيص التشغيلي" },
  { key: "licenseDate", label: "تاريخ الترخيص التشغيلي" },
  { key: "addresseeTitle", label: "المسمى الوظيفي للمخاطب" },
  { key: "recommendation", label: "التوصية" },
  { key: "coopName", label: "اسم التعاونية / مقدم الطلب" },
  { key: "registrationNumber", label: "رقم تسجيل التعاونية" },
  { key: "crNumber", label: "الرقم الموحد للسجل التجاري" },
  { key: "fundingEntity", label: "الجهة التمويلية" },
  { key: "requestNumber", label: "رقم الطلب" },
  { key: "requestDate", label: "تاريخ الطلب" },
  { key: "letterNumber", label: "رقم الخطاب" },
  { key: "letterDate", label: "تاريخ الخطاب" },
  { key: "serviceName", label: "اسم الخدمة" },
];

const KNOWN = new Set(LETTER_VARIABLES.map((v) => v.key));

function str(v: unknown, fallback: string): string {
  return typeof v === "string" && v.trim() ? v : fallback;
}
function bool(v: unknown, fallback: boolean): boolean {
  return v === undefined || v === null ? fallback : Boolean(v);
}

export function normalizeLetterTemplate(input: unknown): LetterTemplateSettings {
  let o: Record<string, unknown> = {};
  if (typeof input === "string") {
    try {
      const p = JSON.parse(input || "{}");
      if (p && typeof p === "object") o = p as Record<string, unknown>;
    } catch {
      o = {};
    }
  } else if (input && typeof input === "object") {
    o = input as Record<string, unknown>;
  }
  const d = DEFAULT_LETTER_TEMPLATE;
  const digits = Number(o.sequenceDigits);
  return {
    title: str(o.title, d.title),
    headerOrg: str(o.headerOrg, d.headerOrg),
    body: str(o.body, d.body),
    signerTitle: str(o.signerTitle, d.signerTitle),
    showSeal: bool(o.showSeal, d.showSeal),
    showQr: bool(o.showQr, d.showQr),
    showCertText: bool(o.showCertText, d.showCertText),
    certText: str(o.certText, d.certText),
    numberPrefix: typeof o.numberPrefix === "string" ? o.numberPrefix.trim() : d.numberPrefix,
    sequenceDigits: Number.isFinite(digits) ? Math.min(12, Math.max(1, Math.round(digits))) : d.sequenceDigits,
  };
}

/** متغيرات غير معروفة في المتن — تظهر كما هي مع تنبيه في المعاينة. */
export function unknownLetterVariables(body: string): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
    if (!KNOWN.has(m[1])) found.add(m[1]);
  }
  return [...found];
}

/** استبدال آمن: قيم نصية فقط، والمتغير غير المعروف يبقى كما هو. */
export function renderLetterBody(body: string, values: Record<string, string | undefined>): string {
  return body.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (whole, key: string) =>
    KNOWN.has(key) ? values[key] || "—" : whole
  );
}

/** صيغة الترقيم: بادئة اختيارية + سنة + تسلسل بعدد أرقام مضبوط. */
export function formatLetterNumber(t: LetterTemplateSettings, year: number, sequence: number): string {
  return `${t.numberPrefix}${year}${String(sequence).padStart(t.sequenceDigits, "0")}`;
}
