import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeRequest } from "@/lib/serializers";
import { identityFromRequest, isBeneficiaryOwner } from "@/lib/demo-identity";
import { parseStageFormSettings } from "@/lib/stage-form-settings";
import { normalizeLetterTemplate } from "@/lib/letter-template";
import { checkOutputExpiry } from "@/lib/service-outputs-server";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const reqRecord = await prisma.serviceRequest.findUnique({
    where: { id },
    include: {
      logs: { orderBy: { createdAt: "asc" } },
      service: {
        include: {
          workflow: {
            include: {
              stages: {
                orderBy: { order: "asc" },
                include: {
                  transitions: { where: { isActive: true }, orderBy: { order: "asc" } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!reqRecord) {
    return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
  }
  const user = identityFromRequest(req);
  if (user.role === "BENEFICIARY" && !isBeneficiaryOwner(user, reqRecord)) {
    return NextResponse.json({ error: "هذا الطلب ليس من طلباتك." }, { status: 403 });
  }
  // تنبيه انتهاء مخرجات هذا الطلب عند قراءة تفاصيله (مرة واحدة لكل مخرج)
  await checkOutputExpiry([reqRecord]).catch((err) =>
    console.error("Output expiry check error:", err)
  );

  const currentSmStage = reqRecord.currentStageCode
    ? reqRecord.service.workflow?.stages.find((s) => s.code === reqRecord.currentStageCode)
    : null;

  let currentStageFormSchema: unknown[] = [];
  if (currentSmStage?.stageFormSchema) {
    try {
      const parsed = JSON.parse(currentSmStage.stageFormSchema);
      if (Array.isArray(parsed)) currentStageFormSchema = parsed;
    } catch {
      currentStageFormSchema = [];
    }
  }

  const employeeGroups = await prisma.employeeGroup.findMany({
    where: { isActive: true },
    include: { members: { where: { isActive: true } } },
    orderBy: { nameAr: "asc" },
  });

  const serialized = serializeRequest(reqRecord);
  serialized.letterTemplate = normalizeLetterTemplate((reqRecord.service as { letterTemplate?: string }).letterTemplate);
  const forBeneficiary = req.nextUrl.searchParams.get("audience") === "beneficiary";
  if (forBeneficiary) {
    // أقسام الإجراء الداخلي لا تظهر لمقدم الطلب ولا تصل بياناتها إليه
    const internalKeys = new Set<string>();
    serialized.formSchemaSnapshot = serialized.formSchemaSnapshot
      .map((step) => ({
        ...step,
        sections: step.sections
          .map((sec) => ({
            ...sec,
            fields: sec.fields.filter((f) => {
              const internal = (f.audienceOverride || sec.audience) === "INTERNAL";
              if (internal) internalKeys.add(f.key);
              return !internal;
            }),
          }))
          .filter((sec) => {
            if (sec.fields.length === 0) internalKeys.add(sec.id);
            return sec.fields.length > 0;
          }),
      }))
      .filter((step) => step.sections.length > 0);
    for (const k of internalKeys) delete serialized.formData[k];
    const internalStageCodes = new Set(
      (reqRecord.service.workflow?.stages || [])
        .filter((st) => parseStageFormSettings(st.stageFormSettings, st.actorType).audience === "INTERNAL")
        .map((st) => st.code)
    );
    for (const [code, sub] of Object.entries(serialized.stageFormData || {})) {
      if (internalStageCodes.has(code)) { delete serialized.stageFormData[code]; continue; }
      sub.fields = sub.fields.filter((f) => f.visibleToBeneficiary);
    }
    // نموذج مرحلة الموظف الداخلي لا يصل المستفيد؛ نموذج المستفيد أثناء الإجراء يصله ليعبّئه
    if (currentSmStage && parseStageFormSettings(currentSmStage.stageFormSettings, currentSmStage.actorType).filler !== "BENEFICIARY") {
      currentStageFormSchema = [];
    }
    serialized.integrationOutputs = {};
  }

  return NextResponse.json({
    ...serialized,
    activeTransitions: currentSmStage?.transitions || [],
    currentStageFormSchema,
    currentStageFormSettings: currentSmStage ? parseStageFormSettings(currentSmStage.stageFormSettings, currentSmStage.actorType) : null,
    currentStageActorType: currentSmStage?.actorType || null,
    employeeGroups: forBeneficiary ? [] : employeeGroups.map((g) => ({
      id: g.id,
      code: g.code,
      nameAr: g.nameAr,
      members: g.members.map((m) => ({
        username: m.username,
        displayName: m.displayName || m.username,
      })),
    })),
    stateMachineStages:
      reqRecord.service.workflow?.stages.map((st) => ({
        id: st.id,
        order: st.order,
        code: st.code,
        nameAr: st.nameAr,
        actorType: st.actorType,
        isEnd: st.isEnd,
        beneficiaryStatus: st.beneficiaryStatus,
      })) || [],
  });
}
