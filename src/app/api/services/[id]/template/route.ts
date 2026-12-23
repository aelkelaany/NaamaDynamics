import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { identityFromRequest } from "@/lib/demo-identity";
import { recordAuditLog } from "@/lib/audit-logger";

// تعليم خدمة كقالب مرجعي أو إلغاء ذلك (اعتماد أحمد 2026-12-23).
// القالب يبقى في إدارة الخدمات ومعاينة الإدارة، ويُستبعد من دليل المستفيدين
// وصفحة العرض العامة (انظر GET /api/services وGET /api/services/[id]).
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = identityFromRequest(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "تعليم القوالب من صلاحية مسؤول النظام." },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => ({}));
    if (typeof body.isTemplate !== "boolean") {
      return NextResponse.json(
        { error: "يرجى إرسال isTemplate بقيمة true أو false." },
        { status: 400 }
      );
    }
    const existing = await prisma.service.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
    }
    const updated = await prisma.service.update({
      where: { id },
      data: { isTemplate: body.isTemplate },
      include: {
        _count: { select: { requests: true } },
        system: { select: { id: true, code: true, nameAr: true } },
        subGroup: { select: { id: true, code: true, nameAr: true } },
        workflow: { select: { id: true, code: true, nameAr: true } },
      },
    });
    await recordAuditLog({
      entityType: "SERVICE",
      entityId: updated.id,
      entityName: updated.name,
      action: "UPDATE",
      actorName: user.name,
      actorEmail: user.email,
      summary: body.isTemplate
        ? `حفظ الخدمة «${updated.name}» (${updated.code}) كقالب`
        : `إلغاء قالب الخدمة «${updated.name}» (${updated.code})`,
      details: [
        body.isTemplate
          ? "القالب لا يظهر للمستفيدين في الدليل ولا في صفحة العرض العامة، ويبقى متاحًا لبدء خدمات جديدة من إدارة الخدمات."
          : "عادت الخدمة للظهور بحسب حالتها وبيئتها المعتادة.",
      ],
    });
    return NextResponse.json({
      service: serializeService(updated),
      warning: body.isTemplate
        ? "حُفظت كقالب: لن تظهر للمستفيدين في الدليل ولا في صفحة العرض العامة."
        : null,
    });
  } catch (error) {
    console.error("Template flag error:", error);
    return NextResponse.json({ error: "تعذر تحديث حالة القالب" }, { status: 500 });
  }
}
