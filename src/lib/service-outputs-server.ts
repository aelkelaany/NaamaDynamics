// محرك المخرجات الخادمي (اعتماد أحمد 2026-12-23): إصدار حتمي عند الانتقال
// لمرحلة المخرج (وCOMPLETED عند الاكتمال المقبول)، تنبيه انتهاء مرة واحدة،
// وإلغاء مخرج بسبب. لا تجديد آلي: الانتهاء حالة تُعرض ويُنبَّه عنها فقط.
import { prisma } from "./prisma";
import { demoUserByNationalId } from "./demo-identity";
import {
  COMPLETED_STAGE_CODE,
  effectiveOutputStatus,
  effectiveServiceOutputs,
  formatOutputNumber,
  isExpiryNotificationDue,
  outputExpiresAt,
  outputTemplate,
  parseIssuedOutputs,
  type IssuedOutput,
  type ServiceOutputDef,
} from "./service-outputs";
import type { StageFormSubmission } from "./types";

export interface OutputIssuanceRequest {
  id: string;
  serviceId: string;
  requestNumber: string;
  serviceName: string;
  applicantName: string;
  applicantOrgName?: string | null;
  applicantCrNumber?: string | null;
  formData: string;
  certificateNumber?: string | null;
  certificateIssuedAt?: Date | null;
  certificateExpiresAt?: Date | null;
  letterTemplateSnapshot?: string | null;
  issuedOutputs?: string | null;
  service: {
    outputs?: string | null;
    letterTemplate?: string | null;
    issueCertificate?: boolean | null;
  };
}

export interface OutputIssuanceResult {
  issuedOutputs: IssuedOutput[]; // القائمة الكاملة بعد الإصدار
  newlyIssued: IssuedOutput[];
  // توافق المخرج الأساسي (الأول) مع حقول الشهادة الحالية:
  certificateNumber: string | null;
  certificateIssuedAt: Date | null;
  certificateExpiresAt: Date | null;
  letterTemplateSnapshot: string;
  changed: boolean;
}

function snapshotData(
  req: OutputIssuanceRequest,
  stageFormData: Record<string, StageFormSubmission>
): Record<string, string> {
  const saved: Record<string, unknown> = {};
  for (const sub of Object.values(stageFormData || {})) {
    for (const f of sub.fields || []) saved[f.key] = f.value;
  }
  let fd: Record<string, unknown> = {};
  try {
    fd = JSON.parse(req.formData || "{}");
  } catch {
    fd = {};
  }
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    projectName: s(saved.projectName),
    projectLocation: s(saved.projectLocation),
    licenseNumber: s(saved.licenseNumber || fd.operationalLicenseNumber),
    licenseDate: s(saved.licenseDate),
    addresseeTitle: s(saved.addresseeTitle),
    recommendation: s(saved.recommendation),
    coopName: req.applicantOrgName || req.applicantName,
    registrationNumber: s(fd.registrationNumber),
    crNumber: req.applicantCrNumber || "",
    fundingEntity: s(fd.fundingEntity),
    requestNumber: req.requestNumber,
    serviceName: req.serviceName,
  };
}

async function numberTaken(candidate: string, usedInBatch: Set<string>): Promise<boolean> {
  if (usedInBatch.has(candidate)) return true;
  const byCert = await prisma.serviceRequest.findUnique({
    where: { certificateNumber: candidate },
    select: { id: true },
  });
  if (byCert) return true;
  const byIssued = await prisma.serviceRequest.findFirst({
    where: { issuedOutputs: { contains: `"number":"${candidate}"` } },
    select: { id: true },
  });
  return Boolean(byIssued);
}

async function nextOutputNumber(
  def: ServiceOutputDef,
  now: Date,
  usedInBatch: Set<string>
): Promise<string> {
  const year = now.getFullYear();
  const stem = `${def.numberPrefix}${year}`;
  // نقطة بدء التسلسل: عدد الصادر بنفس البادئة والسنة، ثم تخطي أي تصادم فعلي
  const [certCount, issuedCount] = await Promise.all([
    prisma.serviceRequest.count({
      where: { certificateNumber: { startsWith: stem } },
    }),
    prisma.serviceRequest.count({
      where: { issuedOutputs: { contains: `"number":"${stem}` } },
    }),
  ]);
  let seq = Math.max(certCount, issuedCount) + 1;
  for (;;) {
    const candidate = formatOutputNumber(def, year, seq);
    if (!(await numberTaken(candidate, usedInBatch))) {
      usedInBatch.add(candidate);
      return candidate;
    }
    seq += 1;
  }
}

/**
 * حساب إصدار مخرجات انتقالٍ ما دون حفظ (الحفظ بيد المستدعي ضمن تحديث الطلب):
 * تُصدر المخرجات التي stageCode يساوي مرحلة الهدف، ومخرجات COMPLETED عند
 * الاكتمال المقبول. نفس المخرج لا يُصدر مرتين لنفس الطلب مهما تكرر الانتقال.
 */
export async function computeOutputIssuance(params: {
  request: OutputIssuanceRequest;
  targetStageCode?: string | null;
  completedAccepted?: boolean;
  stageFormData?: Record<string, StageFormSubmission>;
  now?: Date;
}): Promise<OutputIssuanceResult> {
  const { request: req } = params;
  const now = params.now || new Date();
  const defs = effectiveServiceOutputs(
    req.service.outputs,
    req.service.letterTemplate,
    req.service.issueCertificate
  );
  const issued = parseIssuedOutputs(req.issuedOutputs);
  const issuedIds = new Set(issued.map((o) => o.outputId));
  const newlyIssued: IssuedOutput[] = [];
  const usedInBatch = new Set(issued.map((o) => o.number));
  const data = snapshotData(req, params.stageFormData || {});

  const due = defs.filter(
    (def) =>
      !issuedIds.has(def.id) &&
      ((params.targetStageCode && def.stageCode === params.targetStageCode) ||
        (params.completedAccepted && def.stageCode === COMPLETED_STAGE_CODE))
  );

  for (const def of due) {
    const isPrimary = defs[0]?.id === def.id;
    // توافق قديم: شهادة صادرة قبل المخرجات المتعددة تُسجَّل مخرجًا أساسيًا
    // برقمها وتواريخها نفسها بدل إصدار رقم ثانٍ لنفس المخرج.
    if (isPrimary && req.certificateNumber) {
      const issuedAt = req.certificateIssuedAt || now;
      let legacySnapshot: IssuedOutput["snapshot"] | null = null;
      try {
        const parsed = JSON.parse(req.letterTemplateSnapshot || "");
        if (parsed && typeof parsed === "object" && parsed.template) {
          legacySnapshot = {
            template: outputTemplate(def, JSON.stringify(parsed.template)),
            data: { ...data, ...(parsed.data || {}) },
          };
        }
      } catch {
        legacySnapshot = null;
      }
      const entry: IssuedOutput = {
        outputId: def.id,
        name: def.name,
        type: def.type,
        stageCode: def.stageCode,
        number: req.certificateNumber,
        issuedAt: issuedAt.toISOString(),
        expiresAt: (req.certificateExpiresAt ||
          outputExpiresAt(issuedAt, def.validityDays)).toISOString(),
        validityDays: def.validityDays,
        notifyBeforeDays: def.notifyBeforeDays,
        status: "ACTIVE",
        revokedAt: null,
        revokeReason: null,
        revokedBy: null,
        expiryNotifiedAt: null,
        snapshot: legacySnapshot || {
          template: outputTemplate(def, req.service.letterTemplate),
          data,
        },
      };
      issued.push(entry);
      newlyIssued.push(entry);
      usedInBatch.add(entry.number);
      continue;
    }
    const number = await nextOutputNumber(def, now, usedInBatch);
    const entry: IssuedOutput = {
      outputId: def.id,
      name: def.name,
      type: def.type,
      stageCode: def.stageCode,
      number,
      issuedAt: now.toISOString(),
      expiresAt: outputExpiresAt(now, def.validityDays).toISOString(),
      validityDays: def.validityDays,
      notifyBeforeDays: def.notifyBeforeDays,
      status: "ACTIVE",
      revokedAt: null,
      revokeReason: null,
      revokedBy: null,
      expiryNotifiedAt: null,
      snapshot: { template: outputTemplate(def, req.service.letterTemplate), data },
    };
    issued.push(entry);
    newlyIssued.push(entry);
  }

  // المخرج الأساسي (الأول في التعريف) ينعكس على حقول الشهادة الحالية
  // متى صدر — ولو صدر في مرحلة سابقة — دون أن يطغى على شهادة قديمة قائمة.
  const primaryDef = defs[0];
  const primary = primaryDef
    ? issued.find((o) => o.outputId === primaryDef.id)
    : undefined;
  let certificateNumber = req.certificateNumber ?? null;
  let certificateIssuedAt = req.certificateIssuedAt ?? null;
  let certificateExpiresAt = req.certificateExpiresAt ?? null;
  let letterTemplateSnapshot = req.letterTemplateSnapshot || "";
  if (primary && !certificateNumber) {
    certificateNumber = primary.number;
    certificateIssuedAt = new Date(primary.issuedAt);
    certificateExpiresAt = new Date(primary.expiresAt);
    if (!letterTemplateSnapshot) {
      letterTemplateSnapshot = JSON.stringify(primary.snapshot);
    }
  }

  return {
    issuedOutputs: issued,
    newlyIssued,
    certificateNumber,
    certificateIssuedAt,
    certificateExpiresAt,
    letterTemplateSnapshot,
    changed:
      newlyIssued.length > 0 ||
      certificateNumber !== (req.certificateNumber ?? null) ||
      letterTemplateSnapshot !== (req.letterTemplateSnapshot || ""),
  };
}

/** إصدار وحفظ فوري لمسارات لا تحدّث الطلب بنفسها (دفع/إعادة إرسال/مسار قديم). */
export async function issueAndPersistOutputs(params: {
  requestId: string;
  targetStageCode?: string | null;
  completedAccepted?: boolean;
  now?: Date;
}): Promise<IssuedOutput[]> {
  const req = await prisma.serviceRequest.findUnique({
    where: { id: params.requestId },
    include: { service: true },
  });
  if (!req) return [];
  let stageFormData: Record<string, StageFormSubmission> = {};
  try {
    stageFormData = JSON.parse(req.stageFormData || "{}");
  } catch {
    stageFormData = {};
  }
  const result = await computeOutputIssuance({
    request: req,
    targetStageCode: params.targetStageCode,
    completedAccepted: params.completedAccepted,
    stageFormData,
    now: params.now,
  });
  if (result.changed) {
    await prisma.serviceRequest.update({
      where: { id: req.id },
      data: {
        issuedOutputs: JSON.stringify(result.issuedOutputs),
        certificateNumber: result.certificateNumber,
        certificateIssuedAt: result.certificateIssuedAt,
        certificateExpiresAt: result.certificateExpiresAt,
        letterTemplateSnapshot: result.letterTemplateSnapshot,
      },
    });
  }
  return result.newlyIssued;
}

export interface ExpiryCheckRequest {
  id: string;
  requestNumber: string;
  serviceName: string;
  applicantName: string;
  applicantEmail?: string | null;
  applicantPhone?: string | null;
  applicantUserId?: string | null;
  applicantNationalId?: string | null;
  environment?: string | null;
  issuedOutputs?: string | null;
}

export interface ExpiryNotification {
  requestId: string;
  requestNumber: string;
  outputId: string;
  number: string;
  name: string;
  expiresAt: string;
}

/**
 * فحص انتهاء مخرجات طلبات معينة: عند دخول المخرج مدة notifyBeforeDays يُنشأ
 * إشعار واحد للمستفيد (NotificationLog داخل المنصة) ويُوسم المخرج فلا يتكرر.
 * لا تجديد آلي ولا تغيير لحالة المخرج.
 */
export async function checkOutputExpiry(
  requests: ExpiryCheckRequest[],
  now: Date = new Date()
): Promise<ExpiryNotification[]> {
  const notified: ExpiryNotification[] = [];
  for (const req of requests) {
    const issued = parseIssuedOutputs(req.issuedOutputs);
    if (issued.length === 0) continue;
    let changed = false;
    for (const output of issued) {
      if (!isExpiryNotificationDue(output, now)) continue;
      const expired = effectiveOutputStatus(output, now) === "EXPIRED";
      const expiryDate = new Date(output.expiresAt).toLocaleDateString("ar-SA");
      const recipientUserId =
        req.applicantUserId ||
        demoUserByNationalId(req.applicantNationalId)?.id ||
        "";
      await prisma.notificationLog.create({
        data: {
          requestId: req.id,
          requestNumber: req.requestNumber,
          audience: "BENEFICIARY",
          recipientUserId,
          environment: req.environment || "PRODUCTION",
          recipientName: req.applicantName,
          recipientTarget: req.applicantName,
          channel: "IN_APP",
          title: expired
            ? `انتهت صلاحية «${output.name}» رقم ${output.number}`
            : `قرب انتهاء «${output.name}» رقم ${output.number}`,
          message: expired
            ? `انتهت صلاحية مخرج «${output.name}» (رقم ${output.number}) الصادر عن طلبك رقم ${req.requestNumber} على خدمة «${req.serviceName}» بتاريخ ${expiryDate}. لا يُجدَّد تلقائيًا؛ راجع الجهة المختصة إن احتجت تجديده.`
            : `تنتهي صلاحية مخرج «${output.name}» (رقم ${output.number}) الصادر عن طلبك رقم ${req.requestNumber} على خدمة «${req.serviceName}» بتاريخ ${expiryDate}. لا يُجدَّد تلقائيًا؛ راجع الجهة المختصة قبل انتهائه إن احتجت تجديده.`,
          stageCode: output.stageCode || null,
          stageName: null,
          isRead: false,
          status: "SENT",
        },
      });
      output.expiryNotifiedAt = now.toISOString();
      changed = true;
      notified.push({
        requestId: req.id,
        requestNumber: req.requestNumber,
        outputId: output.outputId,
        number: output.number,
        name: output.name,
        expiresAt: output.expiresAt,
      });
    }
    if (changed) {
      await prisma.serviceRequest.update({
        where: { id: req.id },
        data: { issuedOutputs: JSON.stringify(issued) },
      });
      req.issuedOutputs = JSON.stringify(issued);
    }
  }
  return notified;
}

/** فحص شامل لكل الطلبات ذات مخرجات صادرة (لمسؤول النظام). */
export async function checkAllOutputExpiry(
  now: Date = new Date()
): Promise<{ checkedRequests: number; notified: ExpiryNotification[] }> {
  const requests = await prisma.serviceRequest.findMany({
    where: { issuedOutputs: { not: "[]" } },
    select: {
      id: true,
      requestNumber: true,
      serviceName: true,
      applicantName: true,
      applicantEmail: true,
      applicantPhone: true,
      applicantUserId: true,
      applicantNationalId: true,
      environment: true,
      issuedOutputs: true,
    },
  });
  const notified = await checkOutputExpiry(requests, now);
  return { checkedRequests: requests.length, notified };
}
