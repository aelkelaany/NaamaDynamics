import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateAttachmentBytes } from "@/lib/attachments";
import { identityFromRequest } from "@/lib/demo-identity";

// ملف الشروط والأحكام للخدمة (طلب أحمد 2026-12-22): PDF يُرفع فعليًا في الإعداد
// ويُخزن في قاعدة البيانات كالمرفقات الفعلية، بفحص صيغة من المحتوى وحد حجم معلن.
// الرفع/الاستبدال/الحذف لمسؤول النظام، والعرض/التنزيل للمستفيد.
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const service = await prisma.service.findUnique({
    where: { id },
    select: { termsFileName: true, termsFileMime: true, termsFileSize: true, termsFileContent: true },
  });
  if (!service || !service.termsFileContent || !service.termsFileName) {
    return NextResponse.json({ error: "لا يوجد ملف شروط وأحكام لهذه الخدمة." }, { status: 404 });
  }
  const download = request.nextUrl.searchParams.get("download") === "1";
  return new NextResponse(Buffer.from(service.termsFileContent), {
    headers: {
      "Content-Type": service.termsFileMime || "application/pdf",
      "Content-Length": String(service.termsFileSize || service.termsFileContent.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(service.termsFileName)}`,
    },
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = identityFromRequest(request);
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "رفع ملف الشروط والأحكام لمسؤول النظام فقط." }, { status: 403 });
  }
  const { id } = await context.params;
  const service = await prisma.service.findUnique({ where: { id }, select: { id: true } });
  if (!service) {
    return NextResponse.json({ error: "الخدمة غير موجودة." }, { status: 404 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) {
    return NextResponse.json({ error: "لم يُرسل ملف." }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateAttachmentBytes(bytes, file.name, ["pdf"]);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }
  const saved = await prisma.service.update({
    where: { id },
    data: {
      termsFileName: file.name,
      termsFileMime: check.mime,
      termsFileSize: bytes.length,
      termsFileContent: Buffer.from(bytes),
    },
    select: { termsFileName: true, termsFileMime: true, termsFileSize: true },
  });
  return NextResponse.json(
    { termsFile: { fileName: saved.termsFileName, mimeType: saved.termsFileMime, size: saved.termsFileSize } },
    { status: 201 }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = identityFromRequest(request);
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "حذف ملف الشروط والأحكام لمسؤول النظام فقط." }, { status: 403 });
  }
  const { id } = await context.params;
  const service = await prisma.service.findUnique({ where: { id }, select: { id: true } });
  if (!service) {
    return NextResponse.json({ error: "الخدمة غير موجودة." }, { status: 404 });
  }
  await prisma.service.update({
    where: { id },
    data: { termsFileName: "", termsFileMime: "", termsFileSize: 0, termsFileContent: null },
  });
  return NextResponse.json({ deleted: true, termsFile: null });
}
