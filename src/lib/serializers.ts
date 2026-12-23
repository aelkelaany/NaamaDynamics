import { normalizeQuality } from "./launch-checklist";
import { normalizeLetterTemplate } from "./letter-template";
import { effectiveServiceOutputs, parseIssuedOutputs, withEffectiveStatus } from "./service-outputs";
import { effectiveEnvironment } from "./environments";
import type { Service, ServiceRequest, RequestLog } from "@prisma/client";
import type { ParsedRequest, ParsedService } from "./types";
import { unpackFormSchema } from "./rules-engine";
import {
  normalizeAttachments,
  normalizeFaqs,
  normalizeServiceSteps,
  normalizeTerms,
  parseJsonArray,
} from "./service-fields";

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function serializeService(
  s: Service & {
    _count?: { requests: number };
    system?: { id: string; code: string; nameAr: string } | null;
    subGroup?: { id: string; code: string; nameAr: string } | null;
    workflow?: { id: string; code: string; nameAr: string } | null;
  }
): ParsedService {
  const unpackedForm = unpackFormSchema(s.formSchema);
  const termsDetails = normalizeTerms(parseJsonArray(s.terms));
  const attachmentsRaw = parseJsonArray(s.attachments);
  const attachments = normalizeAttachments(
    attachmentsRaw.length > 0 ? attachmentsRaw : parseJsonArray(s.requiredDocs)
  );
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    nameEn: s.nameEn,
    description: s.description,
    overview: s.overview,
    processingMechanism: s.processingMechanism,
    beneficiaryTypes: safeParse(s.beneficiaryTypes, ["INDIVIDUAL"]),
    tags: safeParse(s.tags, []),
    slaDuration: s.slaDuration,
    responseTime: s.responseTime,
    fees: s.fees,
    launchDate: s.launchDate,
    requiredDocs: attachments
      .filter((a) => a.isActive)
      .map((a) => a.descriptionAr)
      .filter(Boolean),
    terms: termsDetails
      .filter((t) => t.isActive)
      .map((t) => t.descriptionAr)
      .filter(Boolean),
    parentServiceId: s.parentServiceId ?? "",
    sectorName: s.sectorName ?? "",
    classification: s.classification ?? "",
    descriptionEn: s.descriptionEn ?? "",
    overviewEn: s.overviewEn ?? "",
    isActive: s.isActive ?? true,
    isBeta: s.isBeta ?? false,
    isCustom: s.isCustom ?? false,
    isLicensing: s.isLicensing ?? false,
    isSeasonal: s.isSeasonal ?? false,
    isExternal: s.isExternal ?? false,
    isNaamaApp: s.isNaamaApp ?? false,
    isMobileOnly: s.isMobileOnly ?? false,
    isSeparateApp: s.isSeparateApp ?? false,
    isTawakkalna: s.isTawakkalna ?? false,
    isWhatsapp: s.isWhatsapp ?? false,
    prodRequestUrlAr: s.prodRequestUrlAr ?? "",
    prodRequestUrlEn: s.prodRequestUrlEn ?? "",
    prodPublished: s.prodPublished ?? false,
    testRequestUrlAr: s.testRequestUrlAr ?? "",
    testRequestUrlEn: s.testRequestUrlEn ?? "",
    testPublishDate: s.testPublishDate ?? "",
    testPublished: s.testPublished ?? false,
    videoUrls: parseJsonArray<string>(s.videoUrls),
    userGuideUrlAr: s.userGuideUrlAr ?? "",
    userGuideUrlEn: s.userGuideUrlEn ?? "",
    tagsEn: parseJsonArray<string>(s.tagsEn),
    serviceLanguage: s.serviceLanguage ?? "",
    slaAgreementUrl: (s as { slaAgreementUrl?: string }).slaAgreementUrl ?? "",
    beneficiarySubTypes: s.beneficiarySubTypes ?? "",
    serviceSteps: normalizeServiceSteps(parseJsonArray(s.serviceSteps)),
    attachments,
    faqs: normalizeFaqs(parseJsonArray(s.faqs)),
    termsDetails,
    termsFile: (s as { termsFileName?: string }).termsFileName
      ? {
          fileName: (s as { termsFileName?: string }).termsFileName as string,
          mimeType: (s as { termsFileMime?: string }).termsFileMime || "application/pdf",
          size: (s as { termsFileSize?: number }).termsFileSize || 0,
        }
      : null,
    formSchema: unpackedForm.steps,
    businessRules: unpackedForm.businessRules,
    workflowSteps: safeParse(s.workflowSteps, []),
    systemId: s.systemId,
    subGroupId: s.subGroupId,
    workflowId: s.workflowId,
    system: s.system ?? null,
    subGroup: s.subGroup ?? null,
    workflow: s.workflow ?? null,
    issueCertificate: s.issueCertificate ?? true,
    eligibilityRules: safeParse(s.eligibilityRules, { generalRules: [] }),
    status: s.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
    environment: effectiveEnvironment(s as { status: string; environment?: string }),
    qualityChecklist: normalizeQuality(safeParse((s as { qualityChecklist?: string }).qualityChecklist || "{}", {})),
    letterTemplate: normalizeLetterTemplate((s as { letterTemplate?: string }).letterTemplate),
    outputs: effectiveServiceOutputs(
      (s as { outputs?: string }).outputs,
      (s as { letterTemplate?: string }).letterTemplate,
      s.issueCertificate
    ),
    launchedAt: (s as { launchedAt?: Date | null }).launchedAt?.toISOString() ?? null,
    isTemplate: (s as { isTemplate?: boolean }).isTemplate ?? false,
    version: s.version,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    _count: s._count,
  };
}

export function serializeRequest(
  r: ServiceRequest & { logs?: RequestLog[] }
): ParsedRequest {
  const unpackedSnapshot = unpackFormSchema(r.formSchemaSnapshot);
  return {
    id: r.id,
    requestNumber: r.requestNumber,
    serviceId: r.serviceId,
    serviceName: r.serviceName,
    serviceVersion: r.serviceVersion,
    systemId: r.systemId,
    applicantName: r.applicantName,
    applicantNationalId: r.applicantNationalId,
    applicantType: r.applicantType as ParsedRequest["applicantType"],
    applicantEmail: r.applicantEmail,
    applicantPhone: r.applicantPhone,
    applicantOrgName: r.applicantOrgName,
    applicantCrNumber: r.applicantCrNumber,
    applicantAddress: r.applicantAddress,
    termsAcceptedAt: r.termsAcceptedAt.toISOString(),
    formData: safeParse(r.formData, {}),
    formSchemaSnapshot: unpackedSnapshot.steps,
    businessRulesSnapshot: unpackedSnapshot.businessRules,
    workflowSnapshot: safeParse(r.workflowSnapshot, []),
    integrationOutputs: safeParse(r.integrationOutputs, {}),
    stageFormData: safeParse(r.stageFormData, {}),
    assignedToUser: r.assignedToUser ?? null,
    currentStepIndex: r.currentStepIndex,
    currentStageCode: r.currentStageCode,
    currentStageName: r.currentStageName,
    status: r.status as ParsedRequest["status"],
    beneficiaryStatus: (r.beneficiaryStatus || "UNDER_REVIEW") as ParsedRequest["beneficiaryStatus"],
    returnReason: r.returnReason,
    finalOutcomeLabel: r.finalOutcomeLabel ?? null,
    finalDecisionMessage: r.finalDecisionMessage ?? null,
    paymentAmount: r.paymentAmount ?? null,
    paymentInvoiceNo: r.paymentInvoiceNo ?? null,
    paymentStatus: r.paymentStatus ?? null,
    paymentRef: r.paymentRef ?? null,
    paymentReceiptNo: (r as { paymentReceiptNo?: string | null }).paymentReceiptNo ?? null,
    paymentMethod: (r as { paymentMethod?: string | null }).paymentMethod ?? null,
    environment: (r as { environment?: string }).environment || (r.isTrial ? "TEST" : "PRODUCTION"),
    applicantUserId: (r as { applicantUserId?: string }).applicantUserId || "",
    isTrial: Boolean(r.isTrial),
    paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    certificateNumber: r.certificateNumber ?? null,
    certificateIssuedAt: r.certificateIssuedAt ? r.certificateIssuedAt.toISOString() : null,
    certificateExpiresAt: r.certificateExpiresAt ? r.certificateExpiresAt.toISOString() : null,
    letterTemplateSnapshot: safeParse((r as { letterTemplateSnapshot?: string }).letterTemplateSnapshot || "", null),
    issuedOutputs: parseIssuedOutputs((r as { issuedOutputs?: string }).issuedOutputs).map((o) => withEffectiveStatus(o)),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    logs: r.logs?.map((l) => ({
      id: l.id,
      stepIndex: l.stepIndex,
      stepName: l.stepName,
      stepType: l.stepType,
      actorName: l.actorName,
      actorRole: l.actorRole,
      action: l.action,
      comment: l.comment,
      payloadSnapshot: l.payloadSnapshot,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}
