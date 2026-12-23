import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { identityFromRequest } from "@/lib/demo-identity";
import { recordAuditLog } from "@/lib/audit-logger";

// نسخ خدمة كقالب/نسخة جديدة (اعتماد أحمد 2026-12-23):
// نسخ عميق لبطاقة الخدمة وشروطها وقواعدها ونموذجها ومخرجاتها ومسارها،
// والنسخة مسودة في البيئة التجريبية دائمًا. موصلات WSO2 مرجع مشترك لا تُنسخ.
const CLONE_WARNING =
  "تنبيه: نُسخت روابط الخدمة (طلب الخدمة في البيئتين، دليل الاستخدام، اتفاقية مستوى الخدمة، الفيديو) وإعدادات التكامل وموصلات WSO2 كما هي من الخدمة الأصلية — راجعها وعدّلها قبل الإطلاق حتى لا تشير النسخة إلى روابط أو تكاملات الخدمة الأصلية.";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = identityFromRequest(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "نسخ الخدمات من صلاحية مسؤول النظام." },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || "").trim();
    const name = String(body.name || "").trim();
    const asTemplate = body.asTemplate === true;
    if (!code || !name) {
      return NextResponse.json(
        { error: "يرجى إدخال كود واسم الخدمة الجديدة." },
        { status: 400 }
      );
    }
    if (/\s/.test(code)) {
      return NextResponse.json(
        { error: "كود الخدمة لا يقبل مسافات." },
        { status: 400 }
      );
    }

    const source = await prisma.service.findUnique({
      where: { id },
      include: {
        workflow: {
          include: {
            stages: {
              orderBy: { order: "asc" },
              include: {
                transitions: { orderBy: { order: "asc" } },
                actors: true,
              },
            },
          },
        },
      },
    });
    if (!source) {
      return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
    }

    const dup = await prisma.service.findUnique({ where: { code } });
    if (dup) {
      return NextResponse.json(
        { error: `كود الخدمة «${code}» مستخدم أصلًا لخدمة «${dup.name}». اختر كودًا آخر.` },
        { status: 409 }
      );
    }

    // كل شيء في معاملة واحدة: أي فشل (ككود مكرر ظهر بالتوازي) يلغي النسخ كاملًا بلا حفظ جزئي
    const created = await prisma.$transaction(async (tx) => {
      let workflowId: string | null = null;
      if (source.workflow) {
        const wf = source.workflow;
        // كود مسار فريد مشتق من كودي المسار والخدمة الجديدة
        let wfCode = `${wf.code}_COPY_${code}`.slice(0, 120);
        for (let i = 2; await tx.workflow.findUnique({ where: { code: wfCode } }); i++) {
          wfCode = `${wf.code}_COPY_${code}_${i}`.slice(0, 120);
        }
        const clonedWf = await tx.workflow.create({
          data: {
            code: wfCode,
            nameAr: `${wf.nameAr} — ${name}`,
            nameEn: wf.nameEn ? `${wf.nameEn} (Copy)` : "",
            description: wf.description,
            isDefault: false,
            isActive: wf.isActive,
          },
        });
        workflowId = clonedWf.id;
        for (const st of wf.stages) {
          const stage = await tx.workflowStage.create({
            data: {
              workflowId: clonedWf.id,
              order: st.order,
              code: st.code,
              nameAr: st.nameAr,
              nameEn: st.nameEn,
              actorType: st.actorType,
              statusName: st.statusName,
              isStart: st.isStart,
              isEnd: st.isEnd,
              allowApplicantCancel: st.allowApplicantCancel,
              isActive: st.isActive,
              // إعدادات التكامل كما هي؛ الموصل نفسه مرجع مشترك لا يُنسخ
              wso2ConnectorId: st.wso2ConnectorId,
              wso2EndpointPath: st.wso2EndpointPath,
              wso2RequestTemplate: st.wso2RequestTemplate,
              wso2ResponseMapping: st.wso2ResponseMapping,
              stageFormSchema: st.stageFormSchema,
              stageFormSettings: st.stageFormSettings,
              notifications: st.notifications,
              beneficiaryStatus: st.beneficiaryStatus,
            },
          });
          for (const tr of st.transitions) {
            await tx.stageTransition.create({
              data: {
                fromStageId: stage.id,
                order: tr.order,
                actionCode: tr.actionCode,
                actionNameAr: tr.actionNameAr,
                actionColor: tr.actionColor,
                toStageCode: tr.toStageCode,
                toStageNameAr: tr.toStageNameAr,
                requiresComment: tr.requiresComment,
                allowedGroupIds: tr.allowedGroupIds,
                isActive: tr.isActive,
              },
            });
          }
          for (const act of st.actors) {
            await tx.stageActor.create({
              data: { stageId: stage.id, groupId: act.groupId },
            });
          }
        }
      }

      return tx.service.create({
        data: {
          code,
          name,
          nameEn: source.nameEn,
          description: source.description,
          overview: source.overview,
          processingMechanism: source.processingMechanism,
          beneficiaryTypes: source.beneficiaryTypes,
          tags: source.tags,
          slaDuration: source.slaDuration,
          responseTime: source.responseTime,
          fees: source.fees,
          launchDate: source.launchDate,
          requiredDocs: source.requiredDocs,
          terms: source.terms,
          formSchema: source.formSchema,
          workflowSteps: source.workflowSteps,
          workflowId,
          systemId: source.systemId,
          subGroupId: source.subGroupId,
          parentServiceId: source.parentServiceId,
          sectorName: source.sectorName,
          classification: source.classification,
          descriptionEn: source.descriptionEn,
          overviewEn: source.overviewEn,
          isActive: source.isActive,
          isBeta: source.isBeta,
          isCustom: source.isCustom,
          isLicensing: source.isLicensing,
          isSeasonal: source.isSeasonal,
          isExternal: source.isExternal,
          isNaamaApp: source.isNaamaApp,
          isMobileOnly: source.isMobileOnly,
          isSeparateApp: source.isSeparateApp,
          isTawakkalna: source.isTawakkalna,
          isWhatsapp: source.isWhatsapp,
          // الروابط كما هي عمدًا، والتنبيه في الرد يطلب مراجعتها
          prodRequestUrlAr: source.prodRequestUrlAr,
          prodRequestUrlEn: source.prodRequestUrlEn,
          prodPublished: source.prodPublished,
          testRequestUrlAr: source.testRequestUrlAr,
          testRequestUrlEn: source.testRequestUrlEn,
          testPublishDate: source.testPublishDate,
          testPublished: source.testPublished,
          videoUrls: source.videoUrls,
          userGuideUrlAr: source.userGuideUrlAr,
          userGuideUrlEn: source.userGuideUrlEn,
          tagsEn: source.tagsEn,
          serviceLanguage: source.serviceLanguage,
          slaAgreementUrl: source.slaAgreementUrl,
          beneficiarySubTypes: source.beneficiarySubTypes,
          serviceSteps: source.serviceSteps,
          attachments: source.attachments,
          faqs: source.faqs,
          termsFileName: source.termsFileName,
          termsFileMime: source.termsFileMime,
          termsFileSize: source.termsFileSize,
          termsFileContent: source.termsFileContent
            ? Buffer.from(source.termsFileContent)
            : null,
          issueCertificate: source.issueCertificate,
          eligibilityRules: source.eligibilityRules,
          letterTemplate: source.letterTemplate,
          outputs: source.outputs,
          scheduling: source.scheduling,
          // النسخة تبدأ من الصفر في دورة الحياة مهما كانت حالة الأصل
          status: "DRAFT",
          environment: "TEST",
          qualityChecklist: "{}",
          launchedAt: null,
          isTemplate: asTemplate,
          version: 1,
        },
        include: {
          _count: { select: { requests: true } },
          system: { select: { id: true, code: true, nameAr: true } },
          subGroup: { select: { id: true, code: true, nameAr: true } },
          workflow: { select: { id: true, code: true, nameAr: true } },
        },
      });
    });

    await recordAuditLog({
      entityType: "SERVICE",
      entityId: created.id,
      entityName: created.name,
      action: "CREATE",
      actorName: user.name,
      actorEmail: user.email,
      summary: asTemplate
        ? `حفظ نسخة من «${source.name}» (${source.code}) كقالب «${created.name}» (${created.code})`
        : `نسخ الخدمة «${source.name}» (${source.code}) إلى «${created.name}» (${created.code})`,
      details: [
        `الخدمة المصدر: ${source.name} (${source.code})`,
        `حالة النسخة: مسودة في البيئة التجريبية${asTemplate ? " — قالب لا يظهر للمستفيدين" : ""}`,
        created.workflow
          ? `مسار منسوخ بعمق: ${created.workflow.nameAr} (${created.workflow.code})`
          : "لا مسار معالجة في المصدر",
        CLONE_WARNING,
      ],
    });

    return NextResponse.json(
      {
        service: serializeService(created),
        sourceServiceId: source.id,
        warning: CLONE_WARNING,
      },
      { status: 201 }
    );
  } catch (error) {
    const prismaErr = error as { code?: string };
    if (prismaErr?.code === "P2002") {
      return NextResponse.json(
        { error: "الكود مستخدم أصلًا. اختر كودًا آخر." },
        { status: 409 }
      );
    }
    console.error("Clone service error:", error);
    return NextResponse.json({ error: "تعذر نسخ الخدمة" }, { status: 500 });
  }
}
