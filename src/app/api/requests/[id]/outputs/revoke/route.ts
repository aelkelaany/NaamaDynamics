import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { identityFromRequest } from "@/lib/demo-identity";
import { notifyRequestEvent, stageGroupCodes } from "@/lib/notification-engine";
import { serializeRequest } from "@/lib/serializers";
import { parseIssuedOutputs, withEffectiveStatus } from "@/lib/service-outputs";

// إلغاء مخرج صادر بسبب (مسؤول النظام أو موظف مختص بمجموعات مسار الخدمة):
// يصبح status=REVOKED فتظهر حالة «ملغى» في التفاصيل والتحقق فورًا.
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = identityFromRequest(request);
  if (user.role !== "ADMIN" && user.role !== "EMPLOYEE") {
    return NextResponse.json(
      { error: "إلغاء المخرج من صلاحية مسؤول النظام أو الموظف المختص." },
      { status: 403 }
    );
  }
  const body = await request.json().catch(() => ({}));
  const outputId = typeof body.outputId === "string" ? body.outputId.trim() : "";
  const number = typeof body.number === "string" ? body.number.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!outputId && !number) {
    return NextResponse.json(
      { error: "حدد المخرج المراد إلغاؤه بـ outputId أو number." },
      { status: 400 }
    );
  }
  if (!reason) {
    return NextResponse.json({ error: "سبب إلغاء المخرج إلزامي." }, { status: 400 });
  }

  const reqRecord = await prisma.serviceRequest.findUnique({
    where: { id },
    include: {
      service: {
        include: {
          workflow: { include: { stages: { select: { id: true, code: true } } } },
        },
      },
    },
  });
  if (!reqRecord) {
    return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
  }

  const issued = parseIssuedOutputs(reqRecord.issuedOutputs);
  const target = issued.find(
    (o) => (outputId && o.outputId === outputId) || (number && o.number === number)
  );
  if (!target) {
    return NextResponse.json({ error: "المخرج غير موجود على هذا الطلب." }, { status: 404 });
  }
  if (target.status === "REVOKED") {
    return NextResponse.json({ error: "هذا المخرج ملغى بالفعل." }, { status: 400 });
  }

  // الموظف المختص: من مجموعات مرحلة إصدار المخرج، أو أي مرحلة في مسار الخدمة
  // إن صدر عند الاكتمال (COMPLETED) فلا مرحلة مالكة له وحده.
  if (user.role === "EMPLOYEE") {
    const stages = reqRecord.service.workflow?.stages || [];
    const ownerStage = stages.find((st) => st.code === target.stageCode);
    const relevantStages = ownerStage ? [ownerStage] : stages;
    const codeSets = await Promise.all(relevantStages.map((st) => stageGroupCodes(st.id)));
    const allowedCodes = [...new Set(codeSets.flat())];
    if (
      allowedCodes.length > 0 &&
      !user.groupCodes.some((g) => allowedCodes.includes(g))
    ) {
      return NextResponse.json(
        { error: "إلغاء هذا المخرج مقصور على الموظف المختص بمرحلته/مسار خدمته." },
        { status: 403 }
      );
    }
  }

  target.status = "REVOKED";
  target.revokedAt = new Date().toISOString();
  target.revokeReason = reason;
  target.revokedBy = user.name;

  await prisma.requestLog.create({
    data: {
      requestId: id,
      stepIndex: reqRecord.currentStepIndex,
      stepName: reqRecord.currentStageName || "إلغاء مخرج",
      stepType: "HUMAN",
      actorName: user.name,
      actorRole: user.roleLabel,
      action: "OUTPUT_REVOKED",
      comment: `أُلغي مخرج «${target.name}» رقم ${target.number}. السبب: ${reason}`,
    },
  });
  const updated = await prisma.serviceRequest.update({
    where: { id },
    data: { issuedOutputs: JSON.stringify(issued) },
    include: { logs: { orderBy: { createdAt: "asc" } } },
  });
  await notifyRequestEvent({
    request: updated,
    title: `أُلغي مخرج «${target.name}» رقم ${target.number}`,
    message: `أُلغي المخرج الصادر عن طلبك رقم ${updated.requestNumber}. السبب: ${reason}`,
  }).catch(() => {});

  return NextResponse.json({
    ...serializeRequest(updated),
    revokedOutput: withEffectiveStatus(target),
  });
}
