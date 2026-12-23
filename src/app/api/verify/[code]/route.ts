import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkOutputExpiry } from "@/lib/service-outputs-server";
import {
  OUTPUT_STATUS_LABELS,
  effectiveOutputStatus,
  outputTypeLabel,
  parseIssuedOutputs,
  type IssuedOutput,
} from "@/lib/service-outputs";

// التحقق من مخرج/شهادة برقمها: يبحث في المخرجات الصادرة (issuedOutputs)
// أولًا — فتظهر حالة سارٍ/منتهٍ/ملغى ونوع المخرج وتاريخ انتهائه ولو صدر
// في مرحلة وسيطة قبل اكتمال الطلب — ثم التحقق الحالي برقم الشهادة/الطلب.
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const decoded = decodeURIComponent(code).trim();

  const select = {
    id: true,
    requestNumber: true,
    serviceName: true,
    applicantName: true,
    applicantType: true,
    applicantOrgName: true,
    applicantCrNumber: true,
    applicantEmail: true,
    applicantPhone: true,
    applicantUserId: true,
    applicantNationalId: true,
    environment: true,
    certificateNumber: true,
    certificateIssuedAt: true,
    certificateExpiresAt: true,
    finalOutcomeLabel: true,
    issuedOutputs: true,
    updatedAt: true,
  } as const;

  // بحث برقم مخرج صادر (الرقم داخل JSON)، مع تحقق دقيق بعد الجلب
  const safeForContains = decoded.replace(/["\\]/g, "");
  let reqRecord = safeForContains
    ? await prisma.serviceRequest.findFirst({
        where: { issuedOutputs: { contains: `"number":"${safeForContains}"` } },
        select,
      })
    : null;
  let output: IssuedOutput | undefined = reqRecord
    ? parseIssuedOutputs(reqRecord.issuedOutputs).find((o) => o.number === decoded)
    : undefined;
  if (reqRecord && !output) reqRecord = null;

  // توافق حالي: رقم الشهادة أو رقم الطلب (ويُعرض المخرج الأساسي إن وُجد)
  if (!reqRecord) {
    reqRecord = await prisma.serviceRequest.findFirst({
      where: { OR: [{ certificateNumber: decoded }, { requestNumber: decoded }] },
      select,
    });
    if (reqRecord) {
      const issued = parseIssuedOutputs(reqRecord.issuedOutputs);
      output =
        issued.find((o) => o.number === reqRecord!.certificateNumber) || issued[0];
    }
  }

  if (!reqRecord || (!output && !reqRecord.certificateNumber)) {
    return NextResponse.json(
      { valid: false, error: "الشهادة أو التصريح غير موجود أو غير ساري." },
      { status: 404 }
    );
  }

  // تنبيه انتهاء عند فتح صفحة التحقق (مرة واحدة لكل مخرج)
  await checkOutputExpiry([reqRecord]).catch((err) =>
    console.error("Output expiry check error:", err)
  );
  if (output) {
    output =
      parseIssuedOutputs(reqRecord.issuedOutputs).find(
        (o) => o.number === output!.number
      ) || output;
  }

  const now = new Date();
  const status = output
    ? effectiveOutputStatus(output, now)
    : reqRecord.certificateExpiresAt && reqRecord.certificateExpiresAt < now
      ? "EXPIRED"
      : "ACTIVE";
  const rejected = reqRecord.finalOutcomeLabel === "مرفوض" && !output;

  return NextResponse.json({
    valid: status === "ACTIVE" && !rejected,
    expired: status === "EXPIRED",
    revoked: status === "REVOKED",
    status,
    statusLabel: OUTPUT_STATUS_LABELS[status],
    output: output
      ? {
          outputId: output.outputId,
          name: output.name,
          type: output.type,
          typeLabel: outputTypeLabel(output.type),
          stageCode: output.stageCode,
          number: output.number,
          issuedAt: output.issuedAt,
          expiresAt: output.expiresAt,
          status,
          statusLabel: OUTPUT_STATUS_LABELS[status],
          revokeReason: output.revokeReason,
          revokedAt: output.revokedAt,
        }
      : null,
    certificate: {
      requestId: reqRecord.id,
      certificateNumber: output?.number || reqRecord.certificateNumber,
      requestNumber: reqRecord.requestNumber,
      serviceName: reqRecord.serviceName,
      applicantName: reqRecord.applicantName,
      applicantType: reqRecord.applicantType,
      applicantOrgName: reqRecord.applicantOrgName,
      applicantCrNumber: reqRecord.applicantCrNumber,
      issuedAt:
        output?.issuedAt ||
        (reqRecord.certificateIssuedAt || reqRecord.updatedAt).toISOString(),
      expiresAt:
        output?.expiresAt ||
        (reqRecord.certificateExpiresAt
          ? reqRecord.certificateExpiresAt.toISOString()
          : null),
    },
  });
}
