import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { ensureEnterpriseSeeded } from "@/lib/bootstrap-seed";
import { identityFromRequest } from "@/lib/demo-identity";
import { applyServiceFilters, filtersFromSearchParams, validatePublishRange } from "@/lib/service-search";
import { buildXlsx } from "@/lib/xlsx";
import { exportServiceObject, TRANSFER_FORMAT, TRANSFER_VERSION, type ExportedWorkflow } from "@/lib/service-transfer";
import { BENEFICIARY_LABELS, type ParsedService } from "@/lib/types";
import { ENVIRONMENT_LABELS } from "@/lib/environments";

// تصدير الخدمات (وثيقة نما ص32–33): Excel تفصيلي/مختصر للنتائج المفلترة،
// وJSON لخدمة واحدة (?id=) أو كل النتائج، بصيغة قابلة للاستيراد.
// لمسؤول النظام فقط خادميًا.
export async function GET(request: NextRequest) {
  await ensureEnterpriseSeeded();
  const user = identityFromRequest(request);
  if (user.role !== "ADMIN")
    return NextResponse.json({ error: "تصدير الخدمات من صلاحية مسؤول النظام." }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const format = sp.get("format") || "json";
  const mode = sp.get("mode") || "detailed";
  const id = sp.get("id");
  const filters = filtersFromSearchParams(sp);
  const rangeError = validatePublishRange(filters);
  if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 });

  const rows = await prisma.service.findMany({
    where: id ? { id } : {},
    include: {
      _count: { select: { requests: true } },
      system: { select: { id: true, code: true, nameAr: true } },
      subGroup: { select: { id: true, code: true, nameAr: true } },
      workflow: { select: { id: true, code: true, nameAr: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  let services = rows.map(serializeService);
  if (!id) services = applyServiceFilters(services, filters);
  if (id && services.length === 0)
    return NextResponse.json({ error: "الخدمة غير موجودة." }, { status: 404 });

  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "xlsx") {
    const cardUrl = (s: ParsedService) => `/services/${s.id}`;
    const beneficiaries = (s: ParsedService) =>
      s.beneficiaryTypes.map((b) => BENEFICIARY_LABELS[b] || b).join("، ");
    let headers: string[];
    let data: (string | number)[][];
    if (mode === "summary") {
      // مختصر الوثيقة: الكود، الاسم عربي/انجليزي، النظام عربي/انجليزي، الوصف المختصر عربي/انجليزي، رابط كارت الخدمة
      headers = ["كود الخدمة", "الاسم عربي", "الاسم انجليزي", "النظام عربي", "النظام انجليزي", "الوصف المختصر عربي", "الوصف المختصر انجليزي", "رابط كارت الخدمة"];
      data = services.map((s) => [s.code, s.name, s.nameEn || "", s.system?.nameAr || "", s.system?.code || "", s.description, s.descriptionEn || "", cardUrl(s)]);
    } else {
      headers = [
        "كود الخدمة", "الاسم عربي", "الاسم انجليزي", "الوصف المختصر عربي", "الوصف المختصر انجليزي",
        "الوصف عربي", "الوصف انجليزي", "القطاع عربي", "القطاع انجليزي", "التصنيف عربي", "التصنيف انجليزي",
        "النظام عربي", "النظام انجليزي", "رابط فيديو وصف الخدمة بالعربية", "رابط فيديو وصف الخدمة بالإنجليزية",
        "رابط دليل المستخدم بالعربية", "رابط دليل المستخدم بالإنجليزية", "المستفيدين من الخدمة",
        "شروط الخدمة", "خطوات الخدمة", "مرفقات الخدمة", "تاريخ النشر البيئة الفعلية", "رابط كارت الخدمة",
        "الحالة", "البيئة", "الرسوم", "مدة التجاوب", "لغة الخدمة", "رابط اتفاقية مستوى الخدمة",
      ];
      data = services.map((s) => [
        s.code, s.name, s.nameEn || "", s.description, s.descriptionEn || "",
        s.overview, s.overviewEn || "", s.sectorName || "", "", s.classification || "", "",
        s.system?.nameAr || "", s.system?.code || "",
        (s.videoUrls || [])[0] || "", (s.videoUrls || [])[1] || "",
        s.userGuideUrlAr || "", s.userGuideUrlEn || "", beneficiaries(s),
        (s.termsDetails || []).map((t) => t.descriptionAr).join(" | "),
        (s.serviceSteps || []).map((t) => t.descriptionAr).join(" | "),
        (s.attachments || []).map((t) => `${t.descriptionAr}${t.isRequired ? " (إلزامي)" : ""}`).join(" | "),
        s.launchDate, cardUrl(s),
        s.status === "PUBLISHED" ? "مطلقة" : "مسودة",
        ENVIRONMENT_LABELS[s.environment || "TEST"], s.fees, s.responseTime,
        s.serviceLanguage || "", s.slaAgreementUrl || "",
      ]);
    }
    const buf = buildXlsx(headers, data);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="services-${mode}-${stamp}.xlsx"`,
      },
    });
  }

  // JSON قابل للاستيراد: البطاقة + النموذج + المسار بمراحله وانتقالاته ومجموعاته
  const workflowIds = [...new Set(services.map((s) => s.workflowId).filter(Boolean))] as string[];
  const workflows = workflowIds.length
    ? await prisma.workflow.findMany({
        where: { id: { in: workflowIds } },
        include: {
          stages: {
            orderBy: { order: "asc" },
            include: {
              transitions: { orderBy: { order: "asc" } },
              actors: { include: { group: { select: { code: true } } } },
            },
          },
        },
      })
    : [];
  const workflowById = new Map<string, ExportedWorkflow>(
    workflows.map((w) => [
      w.id,
      {
        code: w.code,
        nameAr: w.nameAr,
        nameEn: w.nameEn,
        description: w.description,
        stages: w.stages.map((st) => ({
          order: st.order, code: st.code, nameAr: st.nameAr, nameEn: st.nameEn,
          actorType: st.actorType, statusName: st.statusName, isStart: st.isStart,
          isEnd: st.isEnd, allowApplicantCancel: st.allowApplicantCancel, isActive: st.isActive,
          stageFormSchema: JSON.parse(st.stageFormSchema || "[]"),
          notifications: JSON.parse(st.notifications || "[]"),
          beneficiaryStatus: st.beneficiaryStatus,
          groupCodes: st.actors.map((a) => a.group.code),
          transitions: st.transitions.map((t) => ({
            order: t.order, actionCode: t.actionCode, actionNameAr: t.actionNameAr,
            actionColor: t.actionColor, toStageCode: t.toStageCode,
            toStageNameAr: t.toStageNameAr, requiresComment: t.requiresComment, isActive: t.isActive,
          })),
        })),
      },
    ])
  );
  const parentIds = [...new Set(services.map((s) => s.parentServiceId).filter(Boolean))] as string[];
  const parents = parentIds.length
    ? await prisma.service.findMany({ where: { id: { in: parentIds } }, select: { id: true, code: true } })
    : [];
  const parentCode = new Map(parents.map((p) => [p.id, p.code]));

  const payload = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt: new Date().toISOString(),
    services: services.map((s) =>
      exportServiceObject(s, s.workflowId ? workflowById.get(s.workflowId) || null : null, parentCode.get(s.parentServiceId || "") || "")
    ),
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="services-${stamp}.json"`,
    },
  });
}
