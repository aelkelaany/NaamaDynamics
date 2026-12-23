import type { AttachmentValue } from "./attachments";

// رفع مرفق فعلي من الواجهة؛ الخادم يفحص المحتوى والحجم ويرفض المخالف برسالة عربية.
export async function uploadAttachment(
  file: File,
  fieldKey: string,
  allowed = "pdf,jpg,png"
): Promise<AttachmentValue> {
  const form = new FormData();
  form.append("file", file);
  form.append("fieldKey", fieldKey);
  form.append("allowed", allowed);
  const res = await fetch("/api/attachments", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "تعذر رفع الملف");
  return data as AttachmentValue;
}

export async function deleteAttachment(attachmentId: string): Promise<void> {
  await fetch(`/api/attachments/${attachmentId}`, { method: "DELETE" }).catch(() => {});
}
