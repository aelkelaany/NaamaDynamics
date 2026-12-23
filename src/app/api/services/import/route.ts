import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeService } from "@/lib/serializers";
import { ensureEnterpriseSeeded } from "@/lib/bootstrap-seed";
import { identityFromRequest } from "@/lib/demo-identity";
import { serviceSetupDataFromBody } from "@/lib/service-fields";
import { validateProcedureLinks } from "@/lib/procedure-link";
import { packFormSchema } from "@/lib/rules-engine";
import { recordAuditLog } from "@/lib/audit-logger";
import { candidateSummary, parseImportPayload, type ImportCandidate } from "@/lib/service-transfer";

// استيراد خدمة من ملف JSON (وثيقة نما ص33–37): معاينة قبل الحفظ، تحقق حقلًا
// بحقل بتقرير عربي، الحفظ مسودة في البيئة التجريبية دائمًا، الكود المكرر لا
// يُحفظ صامتًا (يُرفض أو كود جديد صريح)، لمسؤول النظام فقط.
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const arr = (v: unknown) => (Array.isArray(v) ? v : []);

async function duplicateInfo(c: ImportCandidate, override?: string) {
  const code = (override || str(c.data.code)).trim();
  const existing = code ? await prisma.service.findUnique({ where: { code }, select: { name: true } }) : null;
  return { code, duplicateOf: existing?.name || null };
}

async function resolveWorkflow(c: ImportCandidate, notes: string[]): Promise<string | null> {
  const w = c.data.workflow as Record<string, unknown> | null;
  if (!w) return null;
  const code = str(w.code).trim();
  const existing = await prisma.workflow.findUnique({ where: { code } });
  if (existing) {
    notes.push(`المسار «${code}» موجود أصلًا؛ رُبطت الخدمة به دون تعديله.`);
    return existing.id;
  }
  const created = await prisma.workflow.create({
    data: {
      code,
      nameAr: str(w.nameAr) || code,
      nameEn: str(w.nameEn),
      description: str(w.description),
      isDefault: false,
      isActive: true,
    },
  });
  for (const rawStage of arr(w.stages)) {
    const st = rawStage as Record<string, unknown>;
    const stage = await prisma.workflowStage.create({
      data: {
        workflowId: created.id,
        order: Number(st.order) || 1,
        code: str(st.code),
        nameAr: str(st.nameAr) || str(st.code),
        nameEn: str(st.nameEn),
        actorType: str(st.actorType) || "EMPLOYEE_GROUP",
        statusName: str(st.statusName),
        isStart: Boolean(st.isStart),
        isEnd: Boolean(st.isEnd),
        allowApplicantCancel: Boolean(st.allowApplicantCancel),
        isActive: st.isActive !== false,
        stageFormSchema: JSON.stringify(arr(st.stageFormSchema)),
        notifications: JSON.stringify(arr(st.notifications)),
        beneficiaryStatus: str(st.beneficiaryStatus) || "UNDER_REVIEW",
      },
    });
    for (const rawT of arr(st.transitions)) {
      const t = rawT as Record<string, unknown>;
      await prisma.stageTransition.create({
        data: {
          fromStageId: stage.id,
          order: Number(t.order) || 1,
          actionCode: str(t.actionCode),
          actionNameAr: str(t.actionNameAr),
          actionColor: str(t.actionColor) || "green",
          toStageCode: str(t.toStageCode),
          toStageNameAr: str(t.toStageNameAr),
          requiresComment: Boolean(t.requiresComment),
          isActive: t.isActive !== false,
        },
      });
    }
    for (const groupCode of arr(st.groupCodes).map(str)) {
      const group = await prisma.employeeGroup.findUnique({ where: { code: groupCode } });
      if (group) {
        await prisma.stageActor.create({ data: { stageId: stage.id, groupId: group.id } });
      } else {
        notes.push(`مجموعة «${groupCode}» في مرحلة «${str(st.nameAr)}» غير موجودة؛ لم تُربط.`);
      }
    }
  }
  notes.push(`أُنشئ المسار «${code}» بمراحله من الملف.`);
  return created.id;
}

export async function POST(request: NextRequest) {
  try {
    await ensureEnterpriseSeeded();
    const user = identityFromRequest(request);
    if (user.role !== "ADMIN")
      return NextResponse.json({ error: "استيراد الخدمات من صلاحية مسؤول النظام." }, { status: 403 });
    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "جسم الطلب ليس JSON صالحًا." }, { status: 400 });
    const mode = body.mode === "commit" ? "commit" : "preview";
    const overrides: Record<string, string> = body.codeOverrides || {};
    const { candidates, fatal } = parseImportPayload(body.payload);
    if (fatal) return NextResponse.json({ error: fatal }, { status: 400 });

    const summaries = [];
    for (const c of candidates) {
      const dup = await duplicateInfo(c, overrides[String(c.index)]);
      summaries.push({ ...candidateSummary(c), effectiveCode: dup.code, duplicateOf: dup.duplicateOf });
    }
    if (mode === "preview") return NextResponse.json({ mode, services: summaries });

    const results = [];
    for (const c of candidates) {
      const summary = summaries[c.index];
      if (c.errors.length) {
        results.push({ index: c.index, ok: false, errors: c.errors });
        continue;
      }
      if (summary.duplicateOf) {
        results.push({
          index: c.index,
          ok: false,
          errors: [{ field: "code", message: `كود الخدمة «${summary.effectiveCode}» مستخدم أصلًا لخدمة «${summary.duplicateOf}». اختر كودًا جديدًا صراحة.` }],
        });
        continue;
      }
      const d = c.data;
      const notes: string[] = [...c.warnings];
      const workflowId = await resolveWorkflow(c, notes);

      const stages = workflowId
        ? await prisma.workflowStage.findMany({
            where: { workflowId },
            select: { code: true, nameAr: true, transitions: { select: { actionCode: true, actionNameAr: true } } },
          })
        : [];
      const linkError = validateProcedureLinks(arr(d.formSchema), stages);
      if (linkError) {
        results.push({ index: c.index, ok: false, errors: [{ field: "formSchema", message: linkError }] });
        continue;
      }

      let systemId: string | null = null;
      let subGroupId: string | null = null;
      if (str(d.systemCode)) {
        const sys = await prisma.ministrySystem.findUnique({ where: { code: str(d.systemCode) } });
        if (sys) {
          systemId = sys.id;
          if (str(d.subGroupCode)) {
            const sub = await prisma.systemSubGroup.findFirst({ where: { systemId: sys.id, code: str(d.subGroupCode) } });
            if (sub) subGroupId = sub.id;
            else notes.push(`المجموعة الفرعية «${str(d.subGroupCode)}» غير موجودة؛ لم تُربط.`);
          }
        } else notes.push(`النظام المالك «${str(d.systemCode)}» غير موجود؛ لم يُربط.`);
      }
      let parentServiceId = "";
      if (str(d.parentServiceCode)) {
        const parent = await prisma.service.findUnique({ where: { code: str(d.parentServiceCode) }, select: { id: true } });
        if (parent) parentServiceId = parent.id;
        else notes.push(`الخدمة الرئيسية «${str(d.parentServiceCode)}» غير موجودة؛ لم تُربط.`);
      }

      const created = await prisma.service.create({
        data: {
          code: summary.effectiveCode,
          name: str(d.name),
          nameEn: str(d.nameEn),
          description: str(d.description),
          overview: str(d.overview) || str(d.description),
          processingMechanism: str(d.processingMechanism) || "يتم مراجعة الطلب إلكترونياً عبر مسار العمل المعتمد وإشعار المستفيد بحالة الطلب.",
          beneficiaryTypes: JSON.stringify(arr(d.beneficiaryTypes).length ? d.beneficiaryTypes : ["INDIVIDUAL"]),
          tags: JSON.stringify(arr(d.tags).length ? d.tags : ["خدمات إلكترونية"]),
          slaDuration: str(d.slaDuration) || "3-5 أيام",
          responseTime: str(d.responseTime) || "فوري",
          fees: str(d.fees) || "مجاناً",
          launchDate: str(d.launchDate) || "1448/06/01",
          ...serviceSetupDataFromBody({ ...d, parentServiceId }),
          formSchema: packFormSchema(arr(d.formSchema) as never, arr(d.businessRules) as never),
          workflowSteps: JSON.stringify(arr(d.workflowSteps)),
          systemId,
          subGroupId,
          workflowId,
          issueCertificate: d.issueCertificate !== undefined ? Boolean(d.issueCertificate) : true,
          eligibilityRules: JSON.stringify(d.eligibilityRules || { generalRules: [] }),
          status: "DRAFT", // الاستيراد مسودة دائمًا
          environment: "TEST", // وفي البيئة التجريبية دائمًا، لا إطلاق مباشر
          qualityChecklist: "{}",
          version: 1,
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
        entityId: created.id,
        entityName: created.name,
        action: "CREATE",
        actorName: user.name,
        actorEmail: user.email,
        summary: `استيراد خدمة من ملف «${created.name}» (${created.code}) مسودة في البيئة التجريبية`,
        details: notes,
      });
      results.push({ index: c.index, ok: true, service: serializeService(created), notes });
    }
    const anyOk = results.some((r) => r.ok);
    return NextResponse.json({ mode, results }, { status: anyOk ? 201 : 400 });
  } catch (error) {
    console.error("Import service error:", error);
    return NextResponse.json({ error: "تعذر استيراد الخدمة من الملف." }, { status: 500 });
  }
}
