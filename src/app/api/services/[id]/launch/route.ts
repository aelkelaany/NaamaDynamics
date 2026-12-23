import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { recordAuditLog } from "@/lib/audit-logger";
import {
  evaluateLaunchChecklist,
  launchBlockers,
  normalizeQuality,
} from "@/lib/launch-checklist";
import {
  checkBilingualCompleteness,
  mergeBilingualBlockers,
} from "@/lib/bilingual-check";
import { identityFromRequest } from "@/lib/demo-identity";
import { effectiveEnvironment } from "@/lib/environments";

// شاشة الإطلاق: حفظ إجراءات الجودة، والإطلاق بعد اكتمال البطاقة والجودة.
// الخادم يرفض الإطلاق الناقص حتى لو بُعث مباشرة دون الشاشة.
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const service = await prisma.service.findUnique({
    where: { id },
    include: {
      _count: { select: { requests: true } },
      system: { select: { id: true, code: true, nameAr: true } },
      subGroup: { select: { id: true, code: true, nameAr: true } },
      workflow: { select: { id: true, code: true, nameAr: true } },
    },
  });
  if (!service) {
    return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
  }

  const user = identityFromRequest(request);
  if (user.role !== "ADMIN" && user.role !== "QUALITY") {
    return NextResponse.json({ error: "بنود الجودة والإطلاق من صلاحية مراجع الجودة ومسؤول النظام." }, { status: 403 });
  }
  const quality = normalizeQuality(
    body.qualityChecklist ?? JSON.parse(service.qualityChecklist || "{}")
  );
  if (body.qualityChecklist) {
    quality.confirmedBy = user.name;
    quality.confirmedAt = new Date().toISOString();
  }
  const parsed = serializeService(service);
  const checklist = evaluateLaunchChecklist(parsed);
  // فحص اكتمال ثنائي اللغة خادميًا: الثنائية الناقصة تُرفض بالناقص مسمى
  // بموضعه، والعربية فقط تمر مع تنبيه في الرد (اعتماد أحمد 2026-12-23).
  const bilingual = checkBilingualCompleteness(parsed);
  const blockers = mergeBilingualBlockers(launchBlockers(parsed, quality), bilingual);
  const warnings = bilingual.warnings;

  if (!body.launch) {
    const saved = await prisma.service.update({
      where: { id },
      data: { qualityChecklist: JSON.stringify(quality) },
      include: {
        _count: { select: { requests: true } },
        system: { select: { id: true, code: true, nameAr: true } },
        subGroup: { select: { id: true, code: true, nameAr: true } },
        workflow: { select: { id: true, code: true, nameAr: true } },
      },
    });
    return NextResponse.json({ service: serializeService(saved), checklist, blockers, bilingual, warnings });
  }

  if ((service as { isTemplate?: boolean }).isTemplate) {
    return NextResponse.json({ error: "القالب مرجع لبدء خدمات جديدة ولا يُطلق؛ ابدأ خدمة منه أولًا" }, { status: 400 });
  }
  if (service.status === "PUBLISHED") {
    return NextResponse.json({ error: "الخدمة مطلقة أصلًا" }, { status: 400 });
  }
  if (effectiveEnvironment(service) !== "QUALITY") {
    return NextResponse.json(
      { error: "لا إطلاق إلا من بيئة الجودة: انقل الخدمة من التجريبية إلى الجودة أولًا، ثم أكمل بنود الجودة وأطلقها." },
      { status: 400 }
    );
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "إطلاق الخدمة من صلاحية مسؤول النظام بعد اعتماد الجودة." }, { status: 403 });
  }
  if (blockers.length > 0) {
    const bilingualMissing = bilingual.isBilingual ? bilingual.missing : [];
    return NextResponse.json(
      {
        error:
          bilingualMissing.length > 0
            ? `لا يمكن إطلاق خدمة ثنائية اللغة قبل استكمال الترجمة الإنجليزية الناقصة: ${bilingualMissing.map((m) => m.label).join("؛ ")}`
            : "لا يمكن الإطلاق قبل استكمال البنود الناقصة",
        blockers,
        checklist,
        bilingual,
        warnings,
      },
      { status: 400 }
    );
  }

  const launched = await prisma.service.update({
    where: { id },
    data: {
      status: "PUBLISHED",
      environment: "PRODUCTION",
      qualityChecklist: JSON.stringify(quality),
      launchedAt: new Date(),
      prodPublished: true,
      version: service.version + 1,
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
    entityId: launched.id,
    entityName: launched.name,
    action: "UPDATE",
    actorName: user.name,
    actorEmail: user.email,
    summary: `إطلاق الخدمة «${launched.name}» (${launched.code}) بعد اكتمال البطاقة وإجراءات الجودة`,
    details: [
      `وقت الإطلاق: ${launched.launchedAt?.toISOString()}`,
      `أكد الجودة: ${quality.confirmedBy || "—"}`,
      bilingual.isBilingual
        ? `اكتمال ثنائي اللغة: مكتمل (${bilingual.checkedCount} بندًا مفحوصًا)`
        : `لغة الخدمة: ${bilingual.serviceLanguage || "غير محددة"}${warnings.length ? ` — ${warnings.join(" ")}` : ""}`,
    ],
  });
  return NextResponse.json({ service: serializeService(launched), checklist, blockers: [], bilingual, warnings });
}
