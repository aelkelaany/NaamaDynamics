import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { recordAuditLog } from "@/lib/audit-logger";
import { identityFromRequest } from "@/lib/demo-identity";
import { effectiveEnvironment, ENVIRONMENT_LABELS, type ServiceEnvironment } from "@/lib/environments";

// انتقالات بيئات الخدمة خادميًا: تجريبية ← جودة ← إطلاق، وإرجاع للتجريبية بسبب.
// الإطلاق نفسه من شاشة الإطلاق (بوابة الجودة ← الإطلاق) لا من هنا مباشرة.
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = identityFromRequest(request);
  const body = await request.json().catch(() => ({}));
  const to = String(body.to || "") as ServiceEnvironment;
  const reason = String(body.reason || "").trim();

  const service = await prisma.service.findUnique({
    where: { id },
    include: {
      _count: { select: { requests: true } },
      system: { select: { id: true, code: true, nameAr: true } },
      subGroup: { select: { id: true, code: true, nameAr: true } },
      workflow: { select: { id: true, code: true, nameAr: true } },
    },
  });
  if (!service) return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
  const from = effectiveEnvironment(service);

  if (to === "PRODUCTION") {
    return NextResponse.json(
      { error: "الإطلاق يتم من شاشة الإطلاق بعد اكتمال قائمة التحقق وبنود الجودة، ولا إطلاق مباشرًا من التجريبية." },
      { status: 400 }
    );
  }
  const allowed: Record<string, ServiceEnvironment[]> = {
    TEST: ["QUALITY"],
    QUALITY: ["TEST"],
    PRODUCTION: [],
  };
  if (!allowed[from].includes(to)) {
    return NextResponse.json(
      { error: `لا يصح الانتقال من ${ENVIRONMENT_LABELS[from]} إلى ${ENVIRONMENT_LABELS[to] || to}.` },
      { status: 400 }
    );
  }
  if (from === "TEST" && to === "QUALITY" && user.role !== "ADMIN") {
    return NextResponse.json({ error: "نقل الخدمة إلى بيئة الجودة من صلاحية مسؤول النظام." }, { status: 403 });
  }
  if (from === "QUALITY" && to === "TEST") {
    if (user.role !== "ADMIN" && user.role !== "QUALITY") {
      return NextResponse.json({ error: "إرجاع الخدمة للتجريبية من صلاحية مسؤول النظام أو مراجع الجودة." }, { status: 403 });
    }
    if (!reason) {
      return NextResponse.json({ error: "إرجاع الخدمة إلى البيئة التجريبية يتطلب سببًا." }, { status: 400 });
    }
  }

  const updated = await prisma.service.update({
    where: { id },
    data: {
      environment: to,
      status: "DRAFT",
      testPublished: to === "TEST" || to === "QUALITY" ? true : service.testPublished,
      testPublishDate: service.testPublishDate || new Date().toISOString().slice(0, 10),
    },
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
    summary: `نقل الخدمة «${updated.name}» من ${ENVIRONMENT_LABELS[from]} إلى ${ENVIRONMENT_LABELS[to]}`,
    details: reason ? [`السبب: ${reason}`] : [],
  });
  return NextResponse.json({ service: serializeService(updated), from, to });
}
