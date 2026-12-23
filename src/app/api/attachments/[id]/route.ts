import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { identityFromRequest, isBeneficiaryOwner } from "@/lib/demo-identity";

// تنزيل المرفق كما رُفع، وحذفه قبل التقديم/أثناء الإعادة للتعديل فقط؛
// بعد التقديم تبقى نسخة المرفق كما قُدمت ولا تُحذف.
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const att = await prisma.requestAttachment.findUnique({
    where: { id },
    include: { request: { select: { applicantNationalId: true, applicantUserId: true, formSchemaSnapshot: true } } },
  });
  if (!att || att.deletedAt) {
    return NextResponse.json({ error: "المرفق غير موجود" }, { status: 404 });
  }
  // إتاحة العرض والتحميل بإعداد حقل المرفق، منفذة خادميًا
  const user = identityFromRequest(req);
  let access = "BOTH";
  try {
    const steps = JSON.parse(att.request?.formSchemaSnapshot || "[]");
    for (const step of Array.isArray(steps) ? steps : [])
      for (const sec of step.sections || [])
        for (const fld of sec.fields || [])
          if (fld.key === att.fieldKey && fld.attachmentAccess) access = fld.attachmentAccess;
  } catch { /* الافتراضي للكل */ }
  const isApplicant = user.role === "BENEFICIARY";
  if (isApplicant && att.request && !isBeneficiaryOwner(user, att.request)) {
    return NextResponse.json({ error: "هذا المرفق ليس من طلباتك." }, { status: 403 });
  }
  const allowed = user.role === "ADMIN" || access === "BOTH" ||
    (isApplicant ? access === "APPLICANT" : access === "EMPLOYEE");
  if (!allowed) {
    return NextResponse.json({ error: "عرض وتحميل هذا المرفق غير متاحين لك بإعداد الحقل." }, { status: 403 });
  }
  const inline = req.nextUrl.searchParams.get("view") === "1";
  return new NextResponse(Buffer.from(att.content), {
    headers: {
      "Content-Type": att.mimeType,
      "Content-Length": String(att.size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(att.fileName)}`,
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const att = await prisma.requestAttachment.findUnique({
    where: { id },
    include: { request: { select: { status: true } } },
  });
  if (!att || att.deletedAt) {
    return NextResponse.json({ error: "المرفق غير موجود" }, { status: 404 });
  }
  const deletable =
    !att.requestId ||
    att.request?.status === "DRAFT" ||
    att.request?.status === "RETURNED_FOR_EDIT";
  if (!deletable) {
    return NextResponse.json(
      { error: "لا يمكن حذف المرفق بعد تقديم الطلب؛ تبقى نسخته كما قُدمت." },
      { status: 403 }
    );
  }
  await prisma.requestAttachment.update({ where: { id }, data: { deletedAt: new Date() } });
  return NextResponse.json({ deleted: true });
}
