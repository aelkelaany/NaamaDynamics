import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateStageFormSettings } from "@/lib/stage-form-settings";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const workflowId = String(body.workflowId || "");
    const nameAr = String(body.nameAr || "").trim();
    const rawCode = String(body.code || "").trim().replace(/[^A-Za-z0-9_]/g, "");
    const code = rawCode || `Stage_${Math.floor(100 + Math.random() * 899)}`;

    if (!workflowId || !nameAr) {
      return NextResponse.json({ error: "اسم المرحلة ومسار العمل مطلوبان" }, { status: 400 });
    }

    const maxOrder = await prisma.workflowStage.aggregate({
      where: { workflowId },
      _max: { order: true },
    });

    // مرحلة البداية صاحبها المستفيد افتراضيًا (إدخال الطلب) ما لم يُختر منفذ صراحة؛
    // وبداية واحدة فقط في المسار
    const isStartStage = Boolean(body.isStart);
    if (isStartStage) {
      await prisma.workflowStage.updateMany({
        where: { workflowId },
        data: { isStart: false },
      });
    }
    const created = await prisma.workflowStage.create({
      data: {
        workflowId,
        order: body.order ? Number(body.order) : (maxOrder._max.order || 0) + 1,
        code,
        nameAr,
        nameEn: String(body.nameEn || code).trim(),
        actorType: body.actorType || (isStartStage ? "APPLICANT" : "EMPLOYEE_GROUP"),
        statusName: String(body.statusName || nameAr).trim(),
        isStart: Boolean(body.isStart),
        isEnd: Boolean(body.isEnd),
        allowApplicantCancel: body.allowApplicantCancel !== undefined ? Boolean(body.allowApplicantCancel) : isStartStage,
        isActive: body.isActive ?? true,
        wso2ConnectorId: body.wso2ConnectorId || null,
        wso2EndpointPath: body.wso2EndpointPath || null,
        wso2RequestTemplate: body.wso2RequestTemplate || null,
        stageFormSchema: body.stageFormSchema
          ? JSON.stringify(body.stageFormSchema)
          : "[]",
        stageFormSettings: (() => { const v = validateStageFormSettings(body.stageFormSettings); return v ? JSON.stringify(v) : "{}"; })(),
        notifications: body.notifications
          ? typeof body.notifications === "string"
            ? body.notifications
            : JSON.stringify(body.notifications)
          : "[]",
        beneficiaryStatus: body.beneficiaryStatus || (isStartStage ? "DRAFT" : "UNDER_REVIEW"),
      },
      include: { transitions: true, actors: { include: { group: true } } },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error("POST stage error:", err);
    return NextResponse.json({ error: "تعذر إضافة المرحلة، تأكد من عدم تكرار رمز المرحلة" }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const id = String(body.id || "");
    let stageFormSettings: string | undefined;
    if (body.stageFormSettings !== undefined) {
      const v = validateStageFormSettings(body.stageFormSettings);
      if (!v) return NextResponse.json({ error: "إعدادات نموذج المرحلة غير صالحة" }, { status: 400 });
      if (v.actionCode) {
        const st = await prisma.workflowStage.findUnique({ where: { id }, include: { transitions: true } });
        if (!st?.transitions.some((t) => t.actionCode === v.actionCode))
          return NextResponse.json({ error: "القرار المرتبط بنموذج المرحلة غير موجود في إجراءاتها" }, { status: 400 });
      }
      stageFormSettings = JSON.stringify(v);
    }
    if (body.isStart) {
      const existing = await prisma.workflowStage.findUnique({ where: { id } });
      if (existing) {
        await prisma.workflowStage.updateMany({
          where: { workflowId: existing.workflowId, id: { not: id } },
          data: { isStart: false },
        });
      }
    }
    const updated = await prisma.workflowStage.update({
      where: { id },
      data: {
        order: body.order !== undefined ? Number(body.order) : undefined,
        nameAr: body.nameAr,
        nameEn: body.nameEn,
        actorType: body.actorType,
        statusName: body.statusName,
        isStart: body.isStart,
        isEnd: body.isEnd,
        allowApplicantCancel: body.allowApplicantCancel,
        isActive: body.isActive,
        beneficiaryStatus: body.beneficiaryStatus ?? undefined,
        wso2ConnectorId: body.wso2ConnectorId ?? undefined,
        wso2EndpointPath: body.wso2EndpointPath ?? undefined,
        wso2RequestTemplate: body.wso2RequestTemplate ?? undefined,
        stageFormSchema:
          body.stageFormSchema !== undefined
            ? typeof body.stageFormSchema === "string"
              ? body.stageFormSchema
              : JSON.stringify(body.stageFormSchema)
            : undefined,
        stageFormSettings,
        notifications:
          body.notifications !== undefined
            ? typeof body.notifications === "string"
              ? body.notifications
              : JSON.stringify(body.notifications)
            : undefined,
      },
    });
    if (body.nameAr) {
      await prisma.stageTransition.updateMany({
        where: {
          toStageCode: updated.code,
          fromStage: { workflowId: updated.workflowId },
        },
        data: { toStageNameAr: updated.nameAr },
      });
    }
    return NextResponse.json(updated);
  } catch (err) {
    console.error("PUT stage error:", err);
    return NextResponse.json({ error: "تعذر تحديث المرحلة" }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const existing = await prisma.workflowStage.findUnique({ where: { id } });
  if (existing) {
    await prisma.stageTransition.deleteMany({
      where: {
        toStageCode: existing.code,
        fromStage: { workflowId: existing.workflowId },
      },
    });
    await prisma.workflowStage.delete({ where: { id } });
  }
  return NextResponse.json({ deleted: true });
}
