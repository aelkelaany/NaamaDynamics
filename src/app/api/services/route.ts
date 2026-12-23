import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { ensureEnterpriseSeeded } from "@/lib/bootstrap-seed";
import { packFormSchema } from "@/lib/rules-engine";
import { recordAuditLog } from "@/lib/audit-logger";
import type { BeneficiaryType } from "@/lib/types";
import { serviceSetupDataFromBody } from "@/lib/service-fields";
import { validateProcedureLinks } from "@/lib/procedure-link";
import { identityFromRequest } from "@/lib/demo-identity";
import { effectiveEnvironment } from "@/lib/environments";
import { applyServiceFilters, filtersFromSearchParams, validatePublishRange } from "@/lib/service-search";
import { validateNationalityBindings } from "@/lib/general-rules-helper";

export async function GET(request: NextRequest) {
  await ensureEnterpriseSeeded();
  const { searchParams } = new URL(request.url);
  const filters = filtersFromSearchParams(searchParams);
  const rangeError = validatePublishRange(filters);
  if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 });

  // القوالب لا تظهر للمستفيدين: تُستبعد من الدليل العام (طلب المنشورة)
  // ومن أي طلب بهوية غير مسؤول النظام، وتبقى في قائمة إدارة الخدمات.
  const hideTemplates =
    filters.status === "PUBLISHED" || identityFromRequest(request).role !== "ADMIN";
  const services = await prisma.service.findMany({
    where: {
      ...(hideTemplates ? { isTemplate: false } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.systemId ? { systemId: filters.systemId } : {}),
      ...(filters.subGroupId ? { subGroupId: filters.subGroupId } : {}),
      ...(filters.classification ? { classification: filters.classification } : {}),
      ...(filters.sector ? { sectorName: filters.sector } : {}),
      ...(filters.parentServiceId ? { parentServiceId: filters.parentServiceId } : {}),
    },
    include: {
      _count: { select: { requests: true } },
      system: { select: { id: true, code: true, nameAr: true } },
      subGroup: { select: { id: true, code: true, nameAr: true } },
      workflow: { select: { id: true, code: true, nameAr: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // بقية فلاتر الوثيقة التسعة تُطبق خادميًا على النتائج المُسلسلة
  const parsed = applyServiceFilters(services.map(serializeService), {
    ...filters,
    status: undefined,
    systemId: undefined,
    subGroupId: undefined,
    classification: undefined,
    sector: undefined,
    parentServiceId: undefined,
  });
  return NextResponse.json(parsed);
}

export async function POST(request: NextRequest) {
  try {
    await ensureEnterpriseSeeded();
    const user = identityFromRequest(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "إعداد الخدمات من صلاحية مسؤول النظام." }, { status: 403 });
    }
    const body = await request.json();
    const natError = validateNationalityBindings(body.eligibilityRules);
    if (natError) return NextResponse.json({ error: natError }, { status: 400 });
    const code =
      body.code?.trim() ||
      `SRV-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const linkStages = body.workflowId
      ? await prisma.workflowStage.findMany({
          where: { workflowId: body.workflowId },
          select: { code: true, nameAr: true, transitions: { select: { actionCode: true, actionNameAr: true } } },
        })
      : [];
    const linkError = validateProcedureLinks(body.formSchema || [], linkStages);
    if (linkError) return NextResponse.json({ error: linkError }, { status: 400 });

    const existing = await prisma.service.findUnique({ where: { code } });
    if (existing) {
      return NextResponse.json(
        { error: `كود الخدمة «${code}» مستخدم أصلًا لخدمة «${existing.name}». اختر كودًا آخر.` },
        { status: 409 }
      );
    }

    const created = await prisma.service.create({
      data: {
        code,
        name: body.name || "خدمة إلكترونية جديدة",
        nameEn: body.nameEn || "",
        description: body.description || "",
        overview: body.overview || body.description || "",
        processingMechanism:
          body.processingMechanism ||
          "يتم مراجعة الطلب إلكترونياً عبر مسار العمل المعتمد وإشعار المستفيد بحالة الطلب.",
        beneficiaryTypes: JSON.stringify(body.beneficiaryTypes || ["INDIVIDUAL"]),
        tags: JSON.stringify(body.tags || ["خدمات إلكترونية"]),
        slaDuration: body.slaDuration || "3-5 أيام",
        responseTime: body.responseTime || "فوري",
        fees: body.fees || "مجاناً",
        launchDate: body.launchDate || "1448/06/01",
        ...serviceSetupDataFromBody({
          ...body,
          termsDetails:
            body.termsDetails ??
            (body.terms && body.terms.length > 0
              ? body.terms
              : ["أتعهد بصحة جميع البيانات والمستندات المدخلة في هذا الطلب."]),
        }),
        formSchema: packFormSchema(body.formSchema || [], body.businessRules || []),
        workflowSteps: JSON.stringify(body.workflowSteps || []),
        systemId: body.systemId || null,
        subGroupId: body.subGroupId || null,
        workflowId: body.workflowId || null,
        issueCertificate: body.issueCertificate !== undefined ? Boolean(body.issueCertificate) : true,
        eligibilityRules: JSON.stringify(body.eligibilityRules || { generalRules: [] }),
        status: "DRAFT", // قرار 2026-12-22: الحفظ الأول مسودة دائمًا، والإطلاق من شاشة الإطلاق
        environment: "TEST", // تبدأ في البيئة التجريبية: تصميم وتجربة
        version: 1,
      },
      include: {
        _count: { select: { requests: true } },
        system: { select: { id: true, code: true, nameAr: true } },
        subGroup: { select: { id: true, code: true, nameAr: true } },
        workflow: { select: { id: true, code: true, nameAr: true } },
      },
    });

    const stepCount = Array.isArray(body.formSchema) ? body.formSchema.length : 0;
    const ruleCount = Array.isArray(body.businessRules) ? body.businessRules.length : 0;
    await recordAuditLog({
      entityType: "SERVICE",
      entityId: created.id,
      entityName: created.name,
      action: "CREATE",
      actorName: user.name,
      actorEmail: user.email,
      summary: `إنشاء خدمة ونموذج جديد «${created.name}» (${created.code})`,
      details: [
        `رمز الخدمة: ${created.code}`,
        `حالة النشر: ${created.status === "PUBLISHED" ? "منشورة" : "مسودة"}`,
        `عدد خطوات النموذج: ${stepCount} • عدد قواعد الأعمال: ${ruleCount}`,
      ],
    });

    return NextResponse.json(serializeService(created), { status: 201 });
  } catch (error: unknown) {
    console.error("Create service error:", error);
    const prismaErr = error as { code?: string; message?: string };
    if (prismaErr?.code === "P2021") {
      return NextResponse.json(
        { error: "قاعدة البيانات غير مهيأة بعد. يرجى تنفيذ الأمر: npx prisma db push" },
        { status: 500 }
      );
    }
    return NextResponse.json(
      {
        error: `تعذر إنشاء الخدمة: ${prismaErr?.message?.split("\n").pop() || "خطأ غير متوقع في الخادم"}`,
      },
      { status: 500 }
    );
  }
}
