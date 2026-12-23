import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { packFormSchema, unpackFormSchema } from "@/lib/rules-engine";
import { buildServiceDiffDetails, recordAuditLog } from "@/lib/audit-logger";
import { serviceSetupDataFromBody } from "@/lib/service-fields";
import { validateProcedureLinks } from "@/lib/procedure-link";
import { identityFromRequest } from "@/lib/demo-identity";
import { validateNationalityBindings } from "@/lib/general-rules-helper";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const service = await prisma.service.findUnique({
    where: { id },
    include: {
      _count: { select: { requests: true } },
      system: { select: { id: true, code: true, nameAr: true } },
      subGroup: { select: { id: true, code: true, nameAr: true } },
      workflow: { select: { id: true, code: true, nameAr: true } },
    },
  });

  // القالب لا يظهر للمستفيدين في صفحة العرض العامة؛ معاينة الإدارة تبقى متاحة
  if (!service || (service.isTemplate && identityFromRequest(req).role !== "ADMIN")) {
    return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
  }

  return NextResponse.json(serializeService(service));
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = identityFromRequest(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "تعديل إعداد الخدمة من صلاحية مسؤول النظام." }, { status: 403 });
    }
    const body = await request.json();
    const natError = validateNationalityBindings(body.eligibilityRules);
    if (natError) return NextResponse.json({ error: natError }, { status: 400 });

    const existing = await prisma.service.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
    }

    const effectiveWorkflowId =
      body.workflowId !== undefined ? body.workflowId || null : existing.workflowId;
    const effectiveFormSchema =
      body.formSchema ?? unpackFormSchema(existing.formSchema).steps;
    const linkStages = effectiveWorkflowId
      ? await prisma.workflowStage.findMany({
          where: { workflowId: effectiveWorkflowId },
          select: { code: true, nameAr: true, transitions: { select: { actionCode: true, actionNameAr: true } } },
        })
      : [];
    const linkError = validateProcedureLinks(effectiveFormSchema, linkStages);
    if (linkError) return NextResponse.json({ error: linkError }, { status: 400 });

    if (body.code && body.code !== existing.code) {
      const dup = await prisma.service.findUnique({ where: { code: body.code } });
      if (dup) {
        return NextResponse.json(
          { error: `كود الخدمة «${body.code}» مستخدم أصلًا لخدمة «${dup.name}». اختر كودًا آخر.` },
          { status: 409 }
        );
      }
    }
    if (existing.status === "DRAFT" && body.status === "PUBLISHED") {
      return NextResponse.json(
        { error: "لا تُنشر الخدمة من شاشة الإعداد. الإطلاق يتم من شاشة الإطلاق بعد اكتمال البطاقة وإجراءات الجودة." },
        { status: 400 }
      );
    }

    const updated = await prisma.service.update({
      where: { id },
      data: {
        name: body.name ?? existing.name,
        nameEn: body.nameEn ?? existing.nameEn,
        code: body.code ?? existing.code,
        description: body.description ?? existing.description,
        overview: body.overview ?? existing.overview,
        processingMechanism: body.processingMechanism ?? existing.processingMechanism,
        beneficiaryTypes: body.beneficiaryTypes
          ? JSON.stringify(body.beneficiaryTypes)
          : existing.beneficiaryTypes,
        tags: body.tags ? JSON.stringify(body.tags) : existing.tags,
        slaDuration: body.slaDuration ?? existing.slaDuration,
        responseTime: body.responseTime ?? existing.responseTime,
        fees: body.fees ?? existing.fees,
        launchDate: body.launchDate ?? existing.launchDate,
        ...serviceSetupDataFromBody(body, existing as unknown as Record<string, unknown>),
        formSchema:
          body.formSchema || body.businessRules
            ? packFormSchema(
                body.formSchema ?? unpackFormSchema(existing.formSchema).steps,
                body.businessRules ?? unpackFormSchema(existing.formSchema).businessRules
              )
            : existing.formSchema,
        workflowSteps: body.workflowSteps
          ? JSON.stringify(body.workflowSteps)
          : existing.workflowSteps,
        systemId: body.systemId !== undefined ? body.systemId || null : existing.systemId,
        subGroupId: body.subGroupId !== undefined ? body.subGroupId || null : existing.subGroupId,
        workflowId: body.workflowId !== undefined ? body.workflowId || null : existing.workflowId,
        issueCertificate:
          body.issueCertificate !== undefined
            ? Boolean(body.issueCertificate)
            : existing.issueCertificate,
        eligibilityRules:
          body.eligibilityRules !== undefined
            ? JSON.stringify(body.eligibilityRules)
            : existing.eligibilityRules,
        status: body.status ?? existing.status,
        version: existing.version + 1,
      },
      include: {
        _count: { select: { requests: true } },
        system: { select: { id: true, code: true, nameAr: true } },
        subGroup: { select: { id: true, code: true, nameAr: true } },
        workflow: { select: { id: true, code: true, nameAr: true } },
      },
    });

    const details = buildServiceDiffDetails(existing, updated);
    await recordAuditLog({
      entityType: "SERVICE",
      entityId: updated.id,
      entityName: updated.name,
      action: "UPDATE",
      actorName: user.name,
      actorEmail: user.email,
      summary: `تعديل الخدمة والنموذج (الإصدار v${updated.version}) — ${details.length} تغيير`,
      details,
    });

    return NextResponse.json(serializeService(updated));
  } catch (error) {
    console.error("Update service error:", error);
    return NextResponse.json({ error: "تعذر تحديث الخدمة" }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const existing = await prisma.service.findUnique({ where: { id } });
  await prisma.service.delete({ where: { id } });
  if (existing) {
    await recordAuditLog({
      entityType: "SERVICE",
      entityId: existing.id,
      entityName: existing.name,
      action: "DELETE",
      summary: `حذف الخدمة «${existing.name}» (${existing.code}) نهائياً`,
      details: [`رمز الخدمة المحذوفة: ${existing.code}`, `آخر إصدار: v${existing.version}`],
    });
  }
  return NextResponse.json({ deleted: true });
}
