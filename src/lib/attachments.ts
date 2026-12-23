// إدارة المرفقات الحقيقية في حدود البروتوتايب (قرار أحمد 2026-12-22):
// المحتوى يُحفظ في قاعدة البيانات (Bytes) ليناسب PostgreSQL عند أحمد دون مسارات
// ملفات على جهازه، وبحد حجم معلن. الإنتاج يحتاج تخزين كائنات وفحص فيروسات (فجوة موثقة).

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 ميجابايت

export interface AttachmentValue {
  attachmentId: string;
  fileName: string;
  mimeType?: string;
  size?: number;
}

export function attachmentIdOf(value: unknown): string | null {
  if (value && typeof value === "object") {
    const id = (value as Record<string, unknown>).attachmentId;
    if (typeof id === "string" && id) return id;
  }
  return null;
}

/** قيمة قديمة: اسم ملف فقط قبل الرفع الفعلي. */
export function isLegacyAttachmentValue(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

export function attachmentDisplayName(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    return String((value as Record<string, unknown>).fileName || "");
  }
  return "";
}

const SIGNATURES: Array<{ ext: string; mime: string; magic: number[] }> = [
  { ext: "pdf", mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { ext: "jpg", mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  { ext: "png", mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
];

/** يكتشف النوع الفعلي من محتوى الملف (magic bytes) لا من الامتداد. */
export function detectFileType(bytes: Uint8Array): { ext: string; mime: string } | null {
  for (const sig of SIGNATURES) {
    if (sig.magic.every((b, i) => bytes[i] === b)) return { ext: sig.ext, mime: sig.mime };
  }
  return null;
}

export function validateAttachmentBytes(
  bytes: Uint8Array,
  fileName: string,
  allowedExts: string[]
): { ok: true; ext: string; mime: string } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: "الملف فارغ، يرجى اختيار ملف صحيح." };
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `حجم الملف يتجاوز الحد المسموح (${MAX_ATTACHMENT_BYTES / (1024 * 1024)} ميجابايت).`,
    };
  }
  const detected = detectFileType(bytes);
  const allowed = allowedExts.map((e) => e.toLowerCase().replace(".", "").replace("jpeg", "jpg"));
  if (!detected || !allowed.includes(detected.ext)) {
    return {
      ok: false,
      error: `صيغة الملف «${fileName}» غير مسموحة. الصيغ المسموحة: ${allowed.join("، ").toUpperCase()}، ويُتحقق من محتوى الملف الفعلي لا اسمه.`,
    };
  }
  return { ok: true, ext: detected.ext, mime: detected.mime };
}
