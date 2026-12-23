import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { validateAttachmentBytes } from "@/lib/attachments";

// رفع مرفق فعلي: يُفحص المحتوى (magic bytes) والحجم خادميًا قبل الحفظ.
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) {
    return NextResponse.json({ error: "لم يُرسل ملف." }, { status: 400 });
  }
  const allowed = String(form.get("allowed") || "pdf,jpg,png")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateAttachmentBytes(bytes, file.name, allowed);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }
  const saved = await prisma.requestAttachment.create({
    data: {
      fieldKey: String(form.get("fieldKey") || ""),
      sectionId: String(form.get("sectionId") || ""),
      fileName: file.name,
      mimeType: check.mime,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      content: Buffer.from(bytes),
      uploadedBy: String(form.get("uploadedBy") || ""),
    },
    select: { id: true, fileName: true, mimeType: true, size: true, sha256: true },
  });
  return NextResponse.json(
    { attachmentId: saved.id, fileName: saved.fileName, mimeType: saved.mimeType, size: saved.size, sha256: saved.sha256 },
    { status: 201 }
  );
}
