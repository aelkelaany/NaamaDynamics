import { collectAttachmentIds, missingApplicantFields, missingFieldsError, missingStageFields } from "@/lib/server-validation";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeRequest } from "@/lib/serializers";
import { advanceWorkflow } from "@/lib/workflow-engine";
import { unpackFormSchema } from "@/lib/rules-engine";
import { executeServerApiRules } from "@/lib/server-api-rules";
import { dispatchStageNotifications, notifyRequestEvent, stageGroupCodes } from "@/lib/notification-engine";
import { identityFromRequest, isBeneficiaryOwner } from "@/lib/demo-identity";
import { parseStageFormSettings } from "@/lib/stage-form-settings";
import { computeOutputIssuance, issueAndPersistOutputs } from "@/lib/service-outputs-server";
import type {
  WorkflowStepDef,
  StageFormField,
  StageFormSubmission,
} from "@/lib/types";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const {
      action,
      transitionId,
      comment,
      actorName,
      actorUsername,
      actorRole,
      updatedFormData,
      stageFormValues,
      paymentAmount,
      paymentMethod,
      paymentOutcome,
      applicantNationalId,
    } = body;
    // اسم المنفذ من الهوية التجريبية المسجلة، لا من جسم الطلب
    const user = identityFromRequest(request);
    const actorNameFromIdentity = user.name;

    const reqRecord = await prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        service: {
          include: {
            workflow: {
              include: {
                stages: {
                  orderBy: { order: "asc" },
                  include: { transitions: true },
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

    // إلغاء الطلب بيد المستفيد وهو عنده فقط (مسودة أو معاد للتعديل) — لا الموظف، ولا وهو تحت الإجراء
    if (action === "CANCEL_BY_BENEFICIARY") {
      const ownerByIdentity = isBeneficiaryOwner(user, reqRecord);
      const ownerByNationalId = applicantNationalId && String(applicantNationalId) === reqRecord.applicantNationalId;
      if (!ownerByIdentity && !ownerByNationalId) {
        return NextResponse.json(
          { error: "لا يمكن إلغاء الطلب إلا من مقدم الطلب نفسه." },
          { status: 403 }
        );
      }
      const stages = reqRecord.service.workflow?.stages || [];
      const currentStage = reqRecord.currentStageCode
        ? stages.find((st) => st.code === reqRecord.currentStageCode)
        : null;
      const atBeneficiary =
        reqRecord.status === "DRAFT" ||
        reqRecord.status === "RETURNED_FOR_EDIT" ||
        currentStage?.actorType === "BENEFICIARY" ||
        currentStage?.actorType === "APPLICANT";
      if (!atBeneficiary) {
        return NextResponse.json(
          { error: "لا يمكن إلغاء الطلب وهو تحت الإجراء؛ الإلغاء متاح فقط عندما يكون الطلب عند المستفيد (مسودة أو معاد للتعديل)." },
          { status: 400 }
        );
      }
      // سبب الإلغاء اختياري، وإلزامي فقط إن كان الطلب مدفوعًا ويترتب استرجاع
      if (reqRecord.paymentStatus === "PAID" && (!comment || !String(comment).trim())) {
        return NextResponse.json(
          { error: "سبب الإلغاء إلزامي لأن الطلب مدفوع وسيترتب على الإلغاء استرجاع المبلغ." },
          { status: 400 }
        );
      }
      const cancelledStage = stages.find(
        (st) => st.code === "CancelledFinal" || st.nameAr.includes("ملغ")
      );
      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: currentStage?.order ?? reqRecord.currentStepIndex,
          stepName: currentStage?.nameAr || reqRecord.currentStageName || "عند المستفيد",
          stepType: "BENEFICIARY",
          actorName: reqRecord.applicantName,
          actorRole: "المستفيد",
          action: "CANCELLED_BY_BENEFICIARY",
          comment: comment || "قام المستفيد بإلغاء الطلب.",
        },
      });
      const updated = await prisma.serviceRequest.update({
        where: { id },
        data: {
          status: "CANCELLED",
          beneficiaryStatus: "CANCELLED",
          finalOutcomeLabel: "ملغى",
          finalDecisionMessage: "ألغى المستفيد الطلب.",
          paymentStatus: reqRecord.paymentStatus === "PAID" ? "REFUNDED" : reqRecord.paymentInvoiceNo ? "CANCELLED" : reqRecord.paymentStatus,
          returnReason: null,
          assignedToUser: null,
          ...(cancelledStage
            ? { currentStageCode: cancelledStage.code, currentStageName: cancelledStage.nameAr }
            : {}),
        },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });
      await notifyRequestEvent({
        request: updated, title: `أُلغي طلبك رقم ${updated.requestNumber}`,
        message: updated.paymentStatus === "REFUNDED" ? "أُلغي الطلب واسترُجع مبلغ الدفع المحاكى." : "أُلغي الطلب بناءً على طلبك.",
      }).catch(() => {});
      if (cancelledStage) {
        await dispatchStageNotifications({
          stageId: cancelledStage.id,
          stageCode: cancelledStage.code,
          stageName: cancelledStage.nameAr,
          notificationsJson: cancelledStage.notifications,
          request: updated,
        }).catch((err) => console.error("Cancel notification error:", err));
      }
      return NextResponse.json(serializeRequest(updated));
    }

    // State-Machine Transition Execution (from Worflow.png rules!)
    if (action === "TRANSITION" && transitionId) {
      const transition = await prisma.stageTransition.findUnique({
        where: { id: transitionId },
        include: { fromStage: true },
      });
      if (!transition) {
        return NextResponse.json({ error: "قاعدة الانتقال غير موجودة" }, { status: 404 });
      }

      let allowedGroupIds: string[] = [];
      try {
        const parsed = JSON.parse(transition.allowedGroupIds || "[]");
        if (Array.isArray(parsed)) allowedGroupIds = parsed;
      } catch {
        allowedGroupIds = [];
      }
      // صلاحية المرحلة فعليًا: موظف مجموعات المرحلة/الانتقال فقط (والمسؤول استثناء إداري)
      if (transition.fromStage.actorType === "EMPLOYEE_GROUP" && user.role !== "ADMIN") {
        if (user.role !== "EMPLOYEE") {
          return NextResponse.json({ error: "تنفيذ مراحل المعالجة من صلاحية موظف المرحلة." }, { status: 403 });
        }
        const stageCodes = await stageGroupCodes(transition.fromStageId);
        let allowedCodes = stageCodes;
        if (allowedGroupIds.length > 0) {
          const groups = await prisma.employeeGroup.findMany({
            where: { id: { in: allowedGroupIds } }, select: { code: true },
          });
          allowedCodes = groups.map((g) => g.code);
        }
        if (allowedCodes.length > 0 && !user.groupCodes.some((g) => allowedCodes.includes(g))) {
          return NextResponse.json(
            { error: `عذراً، الإجراء "${transition.actionNameAr}" مقصور على مجموعة المرحلة المختصة وليس لديك صلاحية تنفيذه.` },
            { status: 403 }
          );
        }
      }

      if (transition.requiresComment && (!comment || !String(comment).trim())) {
        return NextResponse.json(
          { error: `الإجراء "${transition.actionNameAr}" يتطلب كتابة تعليق للمستفيد.` },
          { status: 400 }
        );
      }

      const targetStage = reqRecord.service.workflow?.stages.find(
        (s) => s.code === transition.toStageCode
      );

      const actionCodeUpper = (transition.actionCode || "").toUpperCase();
      const actionName = transition.actionNameAr || "";
      const targetName = targetStage?.nameAr || transition.toStageNameAr || "";

      const isBeneficiaryTarget =
        targetStage?.actorType === "BENEFICIARY" ||
        targetStage?.actorType === "APPLICANT" ||
        transition.toStageCode === "ReturnedForUpdate" ||
        targetName.includes("للمستفيد") ||
        targetName.includes("مقدم الطلب");

      const isEmployeeTarget =
        Boolean(targetStage) &&
        targetStage?.actorType === "EMPLOYEE_GROUP" &&
        !isBeneficiaryTarget;

      const isReturnToBeneficiaryAction =
        isBeneficiaryTarget ||
        (!isEmployeeTarget &&
          (actionCodeUpper === "RETURN" ||
            actionCodeUpper.includes("RETURN") ||
            actionName.includes("إرجاع") ||
            actionName.includes("ارجاع") ||
            targetName.includes("معاد") ||
            targetName.includes("مُعاد")));

      const isRejectAction =
        transition.toStageCode === "RejectedFinal" ||
        actionCodeUpper === "REJECT" ||
        actionCodeUpper.includes("REJECT") ||
        transition.actionColor === "red" ||
        actionName.includes("رفض");

      const isHoldAction =
        transition.toStageCode === "TemporarilyOnHold" ||
        actionCodeUpper === "HOLD" ||
        actionCodeUpper.includes("HOLD") ||
        actionName.includes("تعليق");

      const isCompleteAction =
        transition.toStageCode === "ApprovedCompleted" ||
        Boolean(targetStage?.isEnd) ||
        actionCodeUpper === "COMPLETE";

      const isCancelAction =
        actionCodeUpper.includes("CANCEL") || actionName.includes("إلغاء الطلب");
      const fromBeneficiaryStage =
        transition.fromStage.actorType === "BENEFICIARY" ||
        transition.fromStage.actorType === "APPLICANT";
      if (isCancelAction && !fromBeneficiaryStage) {
        return NextResponse.json(
          { error: "إلغاء الطلب إجراء المستفيد عندما يكون الطلب عنده، لا إجراء الموظف." },
          { status: 403 }
        );
      }
      // إجراءات مرحلة المستفيد (تقديم / حفظ مسودة / إلغاء) ينفذها مقدم الطلب نفسه لا الموظف
      if (
        fromBeneficiaryStage &&
        !isBeneficiaryOwner(user, reqRecord) &&
        (!applicantNationalId || String(applicantNationalId) !== reqRecord.applicantNationalId)
      ) {
        return NextResponse.json(
          { error: "هذا الإجراء من مرحلة المستفيد، وينفذه مقدم الطلب نفسه عندما يكون الطلب عنده." },
          { status: 403 }
        );
      }
      const isSaveDraftAction =
        actionCodeUpper.includes("DRAFT") || actionName.includes("حفظ مسودة");
      let nextStatus: string = "IN_PROGRESS";
      const targetFormSettings = targetStage ? parseStageFormSettings(targetStage.stageFormSettings, targetStage.actorType) : null;
      const targetNeedsBeneficiaryForm = Boolean(targetStage && targetFormSettings?.filler === "BENEFICIARY" && !targetStage.isEnd && targetStage.stageFormSchema && targetStage.stageFormSchema !== "[]");
      if (isSaveDraftAction) {
        nextStatus = "DRAFT";
      } else if (targetNeedsBeneficiaryForm && !isRejectAction && !isCancelAction) {
        nextStatus = "RETURNED_FOR_EDIT";
      } else if (isCancelAction) {
        nextStatus = "CANCELLED";
      } else if (isReturnToBeneficiaryAction) {
        nextStatus = "RETURNED_FOR_EDIT";
      } else if (isRejectAction) {
        nextStatus = "REJECTED";
      } else if (isHoldAction) {
        nextStatus = "ON_HOLD";
      } else if (isCompleteAction) {
        nextStatus = "COMPLETED";
      }

      const isReturnAction = isReturnToBeneficiaryAction;

      let stageFields: StageFormField[] = [];
      try {
        stageFields = JSON.parse(transition.fromStage.stageFormSchema || "[]");
      } catch {
        stageFields = [];
      }
      const fromFormSettings = parseStageFormSettings(transition.fromStage.stageFormSettings, transition.fromStage.actorType);
      const executorIsBeneficiary = isBeneficiaryOwner(user, reqRecord);
      // نموذج المرحلة يُطالب به من يعبّئه فقط: موظف المرحلة أو المستفيد أثناء الإجراء
      const stageFormAppliesToExecutor =
        (fromFormSettings.filler === "BENEFICIARY") === executorIsBeneficiary &&
        (!fromFormSettings.actionCode || fromFormSettings.actionCode === transition.actionCode);

      const incomingStageValues: Record<string, unknown> =
        stageFormValues && typeof stageFormValues === "object"
          ? (stageFormValues as Record<string, unknown>)
          : {};

      // بوابة الدفع: لا اعتماد/انتقال للأمام قبل سداد مستحق (الدفع المحاكى يعمل فعليًا)
      if (
        !isReturnAction && !isRejectAction && !isHoldAction && !isCancelAction && !isSaveDraftAction &&
        reqRecord.paymentInvoiceNo && (reqRecord.paymentAmount ?? 0) > 0 &&
        reqRecord.paymentStatus !== "PAID"
      ) {
        return NextResponse.json(
          { error: `لا يمكن اعتماد الطلب أو نقله قبل سداد الفاتورة ${reqRecord.paymentInvoiceNo} بمبلغ ${reqRecord.paymentAmount} ر.س (دفع محاكى في البيئة التجريبية).` },
          { status: 400 }
        );
      }

      // بوابة الاعتماد/الانتقال: نموذج المرحلة + أقسام «يُعبَّأ عند مرحلته» المرتبطة بها
      if (!isReturnAction && !isRejectAction && !isHoldAction) {
        const { steps: snapSteps, businessRules: snapRules } = unpackFormSchema(reqRecord.formSchemaSnapshot);
        const mergedData = {
          ...JSON.parse(reqRecord.formData || "{}"),
          ...(updatedFormData || {}),
          ...incomingStageValues,
        };
        const missing = [
          ...(stageFormAppliesToExecutor && fromFormSettings.formType !== "PROCEDURE" && stageFields.length > 0 ? missingStageFields(stageFields, incomingStageValues) : []),
          ...(fromFormSettings.formType === "STAGE" ? [] : missingApplicantFields(snapSteps, snapRules, mergedData, reqRecord.applicantType as never, true, {
            kind: "STAGE",
            stageCode: transition.fromStage.code,
          })),
        ];
        if (missing.length > 0) {
          return NextResponse.json(
            { error: missingFieldsError(missing), missingFields: missing },
            { status: 400 }
          );
        }
      }

      let existingStageFormData: Record<string, StageFormSubmission> = {};
      try {
        existingStageFormData = JSON.parse(reqRecord.stageFormData || "{}");
      } catch {
        existingStageFormData = {};
      }

      let dynamicallyAssignedUser: string | null = null;
      if (stageFields.length > 0) {
        const submittedFields = stageFields
          .filter((fld) => {
            const v = incomingStageValues[fld.key];
            return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
          })
          .map((fld) => {
            const val = incomingStageValues[fld.key];
            if (fld.type === "group_user" && fld.assignNextStage && val) {
              dynamicallyAssignedUser = String(val);
            }
            return {
              key: fld.key,
              label: fld.label,
              type: fld.type,
              value: val,
              visibleToBeneficiary: fromFormSettings.audience === "APPLICANT" || fromFormSettings.filler === "BENEFICIARY" ? true : Boolean(fld.visibleToBeneficiary),
            };
          });

        if (submittedFields.length > 0) {
          existingStageFormData[transition.fromStage.code] = {
            stageCode: transition.fromStage.code,
            stageName: transition.fromStage.nameAr,
            actorName: fromBeneficiaryStage ? reqRecord.applicantName : actorNameFromIdentity,
            submittedAt: new Date().toISOString(),
            fields: submittedFields,
          };
        }
      }

      // Optional dynamic assignment: update if selected on a field with assignNextStage=true,
      // clear when returning to beneficiary / rejecting / completing, otherwise clear previous stage's assignment
      let nextAssignedToUser: string | null = null;
      if (!isReturnAction && !isRejectAction && !isCompleteAction) {
        nextAssignedToUser = dynamicallyAssignedUser || null;
      }

      const logCommentParts: string[] = [];
      if (comment?.trim()) {
        logCommentParts.push(comment.trim());
      } else {
        logCommentParts.push(
          `تم تنفيذ الإجراء "${transition.actionNameAr}" والانتقال إلى "${targetName}".`
        );
      }
      if (dynamicallyAssignedUser) {
        logCommentParts.push(`تم إسناد المرحلة التالية تلقائياً إلى: ${dynamicallyAssignedUser}`);
      }

      // Compute fixed external beneficiaryStatus from targetStage or action semantics
      const explicitBenStatus = targetStage?.beneficiaryStatus;
      let nextBeneficiaryStatus:
        | "UNDER_REVIEW"
        | "RETURNED_TO_BENEFICIARY"
        | "AWAITING_PAYMENT"
        | "COMPLETED" = "UNDER_REVIEW";

      if (
        explicitBenStatus === "AWAITING_PAYMENT" ||
        targetStage?.code === "AwaitingPayment" ||
        targetName.includes("دفع") ||
        targetName.includes("سداد") ||
        actionCodeUpper.includes("PAY")
      ) {
        nextBeneficiaryStatus = "AWAITING_PAYMENT";
      } else if (
        explicitBenStatus === "RETURNED_TO_BENEFICIARY" ||
        isReturnToBeneficiaryAction ||
        targetNeedsBeneficiaryForm
      ) {
        nextBeneficiaryStatus = "RETURNED_TO_BENEFICIARY";
      } else if (
        explicitBenStatus === "COMPLETED" ||
        isRejectAction ||
        isCompleteAction ||
        Boolean(targetStage?.isEnd)
      ) {
        nextBeneficiaryStatus = "COMPLETED";
      }
      if (isCancelAction) {
        nextBeneficiaryStatus = "CANCELLED" as typeof nextBeneficiaryStatus;
      }
      if (isSaveDraftAction) {
        nextBeneficiaryStatus = "DRAFT" as typeof nextBeneficiaryStatus;
      }

      let finalOutcomeLabel: string | null = reqRecord.finalOutcomeLabel ?? null;
      let finalDecisionMessage: string | null = reqRecord.finalDecisionMessage ?? null;
      if (isCancelAction) {
        finalOutcomeLabel = "ملغى";
        finalDecisionMessage = comment?.trim() || "ألغى المستفيد الطلب.";
      } else if (nextBeneficiaryStatus === "COMPLETED") {
        if (isRejectAction) {
          finalOutcomeLabel = "مرفوض";
        } else if (targetName.includes("إغلاق") || targetName.includes("مغلق")) {
          finalOutcomeLabel = "مغلق";
        } else {
          finalOutcomeLabel = "مقبول";
        }
        finalDecisionMessage = comment?.trim() || null;
      }

      let nextPaymentAmount: number | null = reqRecord.paymentAmount ?? null;
      let nextPaymentInvoiceNo: string | null = reqRecord.paymentInvoiceNo ?? null;
      let nextPaymentStatus: string | null = reqRecord.paymentStatus ?? null;
      if (isRejectAction || isCancelAction) {
        nextPaymentStatus = reqRecord.paymentStatus === "PAID" ? "REFUNDED" : reqRecord.paymentInvoiceNo ? "CANCELLED" : nextPaymentStatus;
      }
      if (nextBeneficiaryStatus === "AWAITING_PAYMENT") {
        const parsedFee =
          paymentAmount !== undefined && paymentAmount !== null && !Number.isNaN(Number(paymentAmount))
            ? Number(paymentAmount)
            : reqRecord.paymentAmount ?? 0;
        nextPaymentAmount = parsedFee;
        nextPaymentInvoiceNo =
          reqRecord.paymentInvoiceNo ||
          `SDD-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;
        nextPaymentStatus = "UNPAID";
        logCommentParts.push(
          `تم إصدار فاتورة سداد رقم ${nextPaymentInvoiceNo} بمبلغ ${parsedFee} ريال وإحالة الطلب للمستفيد للدفع`
        );
      }

      // المخرجات المتعددة: إصدار حتمي لمخرجات مرحلة الهدف، ومخرجات COMPLETED
      // عند الاكتمال المقبول، بلا تكرار لنفس المخرج، وصلاحية كل مخرج بأيامه.
      // المخرج الأساسي (الأول) ينعكس على حقول الشهادة/لقطة القالب الحالية.
      const completedAccepted =
        nextBeneficiaryStatus === "COMPLETED" && finalOutcomeLabel === "مقبول";
      const issuance = await computeOutputIssuance({
        request: reqRecord,
        targetStageCode: targetStage?.code || transition.toStageCode,
        completedAccepted,
        stageFormData: existingStageFormData,
      });
      for (const issuedOutput of issuance.newlyIssued) {
        logCommentParts.push(
          `تم إصدار مخرج «${issuedOutput.name}» رقم ${issuedOutput.number} (ينتهي ${new Date(issuedOutput.expiresAt).toLocaleDateString("ar-SA")})`
        );
      }

      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: transition.fromStage.order,
          stepName: transition.fromStage.nameAr,
          stepType: "HUMAN",
          actorName: fromBeneficiaryStage ? reqRecord.applicantName : actorNameFromIdentity,
          actorRole: fromBeneficiaryStage ? "المستفيد" : user.roleLabel,
          action: transition.actionCode,
          comment: logCommentParts.join(" — "),
        },
      });

      const updated = await prisma.serviceRequest.update({
        where: { id },
        data: {
          currentStageCode: targetStage?.code || transition.toStageCode,
          currentStageName: targetName,
          status: nextStatus,
          beneficiaryStatus: nextBeneficiaryStatus,
          returnReason: nextStatus === "RETURNED_FOR_EDIT" ? comment || "يرجى استكمال البيانات" : null,
          finalOutcomeLabel,
          finalDecisionMessage,
          paymentAmount: nextPaymentAmount,
          paymentInvoiceNo: nextPaymentInvoiceNo,
          paymentStatus: nextPaymentStatus,
          certificateNumber: issuance.certificateNumber,
          certificateIssuedAt: issuance.certificateIssuedAt,
          certificateExpiresAt: issuance.certificateExpiresAt,
          letterTemplateSnapshot: issuance.letterTemplateSnapshot,
          issuedOutputs: JSON.stringify(issuance.issuedOutputs),
          stageFormData: JSON.stringify(existingStageFormData),
          assignedToUser: nextAssignedToUser,
        },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });

      await notifyRequestEvent({
        request: updated,
        title: isRejectAction ? `رُفض طلبك رقم ${updated.requestNumber}` : isReturnAction ? `أُعيد طلبك رقم ${updated.requestNumber} للاستكمال` : `تحديث على طلبك رقم ${updated.requestNumber}`,
        message: `${comment?.trim() || `انتقل الطلب إلى مرحلة «${targetName}».`}${nextPaymentStatus === "REFUNDED" ? " واسترُجع مبلغ الدفع المحاكى." : ""}`,
        stageCode: targetStage?.code || transition.toStageCode,
        stageName: targetName,
        toGroupCodes: targetStage ? await stageGroupCodes(targetStage.id) : [],
      }).catch(() => {});
      if (targetStage) {
        await dispatchStageNotifications({
          stageId: targetStage.id,
          stageCode: targetStage.code,
          stageName: targetStage.nameAr,
          notificationsJson: targetStage.notifications,
          request: updated,
        }).catch((err) => console.error("Transition notification error:", err));
      }

      return NextResponse.json(serializeRequest(updated));
    }

    if (action === "CONFIRM_PAYMENT") {
      if (user.role === "BENEFICIARY" && !isBeneficiaryOwner(user, reqRecord)) {
        return NextResponse.json({ error: "الدفع من صلاحية مقدم الطلب نفسه." }, { status: 403 });
      }
      if (!reqRecord.paymentInvoiceNo || reqRecord.paymentStatus === "PAID") {
        return NextResponse.json({ error: "لا توجد فاتورة مستحقة غير مسددة على هذا الطلب." }, { status: 400 });
      }
      // دفع محاكى قابل للتجربة نجاحًا وفشلًا: الفشل لا ينقل الطلب
      if (paymentOutcome === "FAILURE") {
        await prisma.requestLog.create({
          data: {
            requestId: id, stepIndex: reqRecord.currentStepIndex,
            stepName: reqRecord.currentStageName || "الدفع المحاكى", stepType: "WSO2",
            actorName: reqRecord.applicantName, actorRole: "المستفيد",
            action: "PAYMENT_FAILED",
            comment: `فشلت محاولة سداد الفاتورة ${reqRecord.paymentInvoiceNo} (محاكاة بيئة تجريبية) وبقي الطلب في مرحلته.`,
          },
        });
        const failed = await prisma.serviceRequest.update({
          where: { id },
          data: { paymentStatus: "FAILED", paymentMethod: paymentMethod || "SADAD" },
          include: { logs: { orderBy: { createdAt: "asc" } } },
        });
        await notifyRequestEvent({
          request: failed, title: `فشل سداد فاتورة طلبك رقم ${failed.requestNumber}`,
          message: "فشلت محاولة الدفع المحاكاة، ويمكنك إعادة المحاولة. لم يتغير موضع طلبك.",
        }).catch(() => {});
        return NextResponse.json({ ...serializeRequest(failed), paymentFailed: true });
      }
      const stages = reqRecord.service.workflow?.stages || [];
      const currentSmStage = reqRecord.currentStageCode
        ? stages.find((s) => s.code === reqRecord.currentStageCode)
        : null;
      const payTransition = currentSmStage?.transitions.find((t) => t.isActive);
      const nextStageFromPayment = payTransition
        ? stages.find((s) => s.code === payTransition.toStageCode)
        : stages.find(
            (s) =>
              currentSmStage &&
              s.order > currentSmStage.order &&
              s.actorType === "EMPLOYEE_GROUP" &&
              !s.isEnd
          ) || stages.find((s) => s.actorType === "EMPLOYEE_GROUP" && !s.isEnd);

      const paymentRef = `PAY-${Math.floor(10000000 + Math.random() * 89999999)}`;
      const paidAt = new Date();
      const methodLabel =
        paymentMethod === "MADA"
          ? "بطاقة مدى"
          : paymentMethod === "CARD"
            ? "بطاقة ائتمانية (Visa / Mastercard)"
            : paymentMethod === "APPLE_PAY"
              ? "Apple Pay"
              : "نظام سداد (SADAD)";

      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: currentSmStage?.order ?? reqRecord.currentStepIndex,
          stepName: currentSmStage?.nameAr || "التحقق من السداد (سداد / WSO2)",
          stepType: "WSO2",
          actorName: reqRecord.applicantName,
          actorRole: `مستفيد (${reqRecord.applicantType})`,
          action: "PAYMENT_VERIFIED",
          comment: `تم سداد الفاتورة رقم ${reqRecord.paymentInvoiceNo || "—"} بمبلغ ${reqRecord.paymentAmount ?? 0} ريال عبر ${methodLabel} بنجاح (مرجع: ${paymentRef}) وإعادة الطلب للموظف لاستكمال المعالجة.`,
          payloadSnapshot: JSON.stringify({
            invoiceNo: reqRecord.paymentInvoiceNo,
            amount: reqRecord.paymentAmount,
            paymentRef,
            paymentMethod: paymentMethod || "SADAD",
            paymentMethodLabel: methodLabel,
            paid: true,
            verifiedAt: paidAt.toISOString(),
          }),
        },
      });

      const updated = await prisma.serviceRequest.update({
        where: { id },
        data: {
          paymentStatus: "PAID",
          paymentRef,
          paymentReceiptNo: `RCPT-${paymentRef}`,
          paymentMethod: paymentMethod || "SADAD",
          paidAt,
          status: "IN_PROGRESS",
          beneficiaryStatus: "UNDER_REVIEW",
          ...(nextStageFromPayment
            ? {
                currentStageCode: nextStageFromPayment.code,
                currentStageName: nextStageFromPayment.nameAr,
              }
            : {}),
        },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });

      if (nextStageFromPayment) {
        await issueAndPersistOutputs({ requestId: id, targetStageCode: nextStageFromPayment.code }).catch(
          (err) => console.error("Payment output issuance error:", err)
        );
      }
      await notifyRequestEvent({
        request: updated, title: `تم سداد فاتورة طلبك رقم ${updated.requestNumber}`,
        message: `سُددت الفاتورة ${updated.paymentInvoiceNo} بمبلغ ${updated.paymentAmount ?? 0} ر.س (دفع محاكى)، وإيصالك رقم ${updated.paymentReceiptNo}.`,
        toGroupCodes: nextStageFromPayment ? await stageGroupCodes(nextStageFromPayment.id) : [],
      }).catch(() => {});
      if (nextStageFromPayment) {
        await dispatchStageNotifications({
          stageId: nextStageFromPayment.id,
          stageCode: nextStageFromPayment.code,
          stageName: nextStageFromPayment.nameAr,
          notificationsJson: nextStageFromPayment.notifications,
          request: updated,
        }).catch((err) => console.error("Payment notification error:", err));
      }

      return NextResponse.json(serializeRequest(updated));
    }

    const steps = JSON.parse(reqRecord.workflowSnapshot || "[]") as WorkflowStepDef[];
    const currentStep = steps[reqRecord.currentStepIndex];

    if (action === "APPROVE") {
      if (user.role !== "EMPLOYEE" && user.role !== "ADMIN") {
        return NextResponse.json({ error: "الاعتماد من صلاحية موظف المرحلة." }, { status: 403 });
      }
      if (reqRecord.paymentInvoiceNo && (reqRecord.paymentAmount ?? 0) > 0 && reqRecord.paymentStatus !== "PAID") {
        return NextResponse.json({ error: "لا اعتماد قبل سداد الفاتورة المستحقة (دفع محاكى)." }, { status: 400 });
      }
      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: reqRecord.currentStepIndex,
          stepName: currentStep?.name || "خطوة مراجعة",
          stepType: "HUMAN",
          actorName: actorNameFromIdentity,
          actorRole: actorRole || currentStep?.assignedRole || "مراجع",
          action: "APPROVED",
          comment: comment || "تمت الموافقة وإحالة الطلب للخطوة التالية.",
        },
      });

      await prisma.serviceRequest.update({
        where: { id },
        data: {
          currentStepIndex: reqRecord.currentStepIndex + 1,
          returnReason: null,
        },
      });

      const advanced = await advanceWorkflow(id);
      if (advanced?.status === "COMPLETED") {
        await issueAndPersistOutputs({ requestId: id, completedAccepted: true }).catch(
          (err) => console.error("Legacy output issuance error:", err)
        );
        const withOutputs = await prisma.serviceRequest.findUnique({
          where: { id },
          include: { logs: { orderBy: { createdAt: "asc" } } },
        });
        return NextResponse.json(serializeRequest(withOutputs!));
      }
      return NextResponse.json(serializeRequest(advanced!));
    }

    if (action === "REJECT") {
      if (user.role !== "EMPLOYEE" && user.role !== "ADMIN") {
        return NextResponse.json({ error: "الرفض من صلاحية موظف المرحلة." }, { status: 403 });
      }
      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: reqRecord.currentStepIndex,
          stepName: currentStep?.name || "خطوة مراجعة",
          stepType: "HUMAN",
          actorName: actorNameFromIdentity,
          actorRole: actorRole || currentStep?.assignedRole || "مراجع",
          action: "REJECTED",
          comment: comment || "تم رفض الطلب.",
        },
      });

      const updated = await prisma.serviceRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          paymentStatus: reqRecord.paymentStatus === "PAID" ? "REFUNDED" : reqRecord.paymentInvoiceNo ? "CANCELLED" : reqRecord.paymentStatus,
          beneficiaryStatus: "COMPLETED",
          finalOutcomeLabel: "مرفوض",
          finalDecisionMessage: comment || "تم رفض الطلب.",
          returnReason: comment || "تم رفض الطلب",
        },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });

      return NextResponse.json(serializeRequest(updated));
    }

    if (action === "RETURN") {
      if (user.role !== "EMPLOYEE" && user.role !== "ADMIN") {
        return NextResponse.json({ error: "الإعادة من صلاحية موظف المرحلة." }, { status: 403 });
      }
      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: reqRecord.currentStepIndex,
          stepName: currentStep?.name || "خطوة مراجعة",
          stepType: "HUMAN",
          actorName: actorNameFromIdentity,
          actorRole: actorRole || currentStep?.assignedRole || "مراجع",
          action: "RETURNED",
          comment: comment || "يرجى استكمال النواقص وتعديل البيانات وإعادة الإرسال.",
        },
      });

      const updated = await prisma.serviceRequest.update({
        where: { id },
        data: {
          status: "RETURNED_FOR_EDIT",
          beneficiaryStatus: "RETURNED_TO_BENEFICIARY",
          returnReason: comment || "يرجى تعديل البيانات المطلوبة وإعادة الإرسال.",
        },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });

      return NextResponse.json(serializeRequest(updated));
    }

    if (action === "RESUBMIT") {
      if (user.role === "BENEFICIARY" && !isBeneficiaryOwner(user, reqRecord)) {
        return NextResponse.json({ error: "إعادة الإرسال من صلاحية مقدم الطلب نفسه." }, { status: 403 });
      }
      const nextFormData = updatedFormData || JSON.parse(reqRecord.formData || "{}");
      const { steps: snapshotSteps, businessRules } = unpackFormSchema(reqRecord.formSchemaSnapshot);
      // بوابة إعادة الإرسال: تحقق خادمي من نموذج المستفيد كاملًا قبل أي حفظ أو انتقال
      {
        const missing = missingApplicantFields(
          snapshotSteps,
          businessRules,
          nextFormData || {},
          reqRecord.applicantType as never,
          true
        );
        if (missing.length > 0) {
          return NextResponse.json(
            { error: missingFieldsError(missing), missingFields: missing },
            { status: 400 }
          );
        }
      }

      const beforeRes = await executeServerApiRules({
        rules: businessRules,
        trigger: "BEFORE_SUBMIT",
        formData: nextFormData,
        applicant: {
          fullName: reqRecord.applicantName,
          nationalId: reqRecord.applicantNationalId,
          accountType: reqRecord.applicantType,
          email: reqRecord.applicantEmail,
          phone: reqRecord.applicantPhone,
          orgName: reqRecord.applicantOrgName,
          crNumber: reqRecord.applicantCrNumber,
        },
        requestMeta: {
          id: reqRecord.id,
          requestNumber: reqRecord.requestNumber,
        },
      });

      if (beforeRes.blocked) {
        return NextResponse.json(
          { error: beforeRes.errorMessage || "تعذر إعادة إرسال الطلب بناءً على نتيجة التحقق الخارجي." },
          { status: 400 }
        );
      }

      const stages = reqRecord.service.workflow?.stages || [];
      const currentSmStage = reqRecord.currentStageCode
        ? stages.find((s) => s.code === reqRecord.currentStageCode)
        : null;
      // نموذج يعبّئه المستفيد أثناء الإجراء (رد استفسار / استكمال) يُحفظ مع الطلب
      let beneficiaryStageFormData: Record<string, StageFormSubmission> = {};
      try {
        beneficiaryStageFormData = JSON.parse(reqRecord.stageFormData || "{}");
      } catch {
        beneficiaryStageFormData = {};
      }
      if (currentSmStage) {
        let beneficiaryFields: StageFormField[] = [];
        try {
          beneficiaryFields = JSON.parse(currentSmStage.stageFormSchema || "[]");
        } catch {
          beneficiaryFields = [];
        }
        const incoming: Record<string, unknown> =
          stageFormValues && typeof stageFormValues === "object" ? stageFormValues : {};
        const curSettings = parseStageFormSettings(currentSmStage.stageFormSettings, currentSmStage.actorType);
        if (curSettings.filler !== "BENEFICIARY") beneficiaryFields = [];
        const missingStage = missingStageFields(beneficiaryFields, incoming);
        if (missingStage.length > 0) {
          return NextResponse.json(
            { error: missingFieldsError(missingStage), missingFields: missingStage },
            { status: 400 }
          );
        }
        const submitted = beneficiaryFields
          .filter((fld) => {
            const v = incoming[fld.key];
            return v !== undefined && v !== null && v !== "";
          })
          .map((fld) => ({
            key: fld.key,
            label: fld.label,
            type: fld.type,
            value: incoming[fld.key],
            visibleToBeneficiary: true,
          }));
        if (submitted.length > 0) {
          beneficiaryStageFormData[currentSmStage.code] = {
            stageCode: currentSmStage.code,
            stageName: currentSmStage.nameAr,
            actorName: reqRecord.applicantName,
            submittedAt: new Date().toISOString(),
            fields: submitted,
          };
        }
      }
      const resubmitTransition = currentSmStage?.transitions.find(
        (t) => t.isActive && !t.actionCode.toUpperCase().includes("CANCEL")
      );
      const nextStageFromTransition = resubmitTransition
        ? stages.find((s) => s.code === resubmitTransition.toStageCode)
        : null;
      // إعادة الإرسال تعود لأول مرحلة داخلية، لا لمرحلة إدخال الطلب عند المستفيد
      const reviewStage =
        nextStageFromTransition ||
        stages.find((s) => s.code === "InitialReview") ||
        stages.find((s) => s.isStart && s.actorType === "EMPLOYEE_GROUP") ||
        stages.find((s) => s.actorType === "EMPLOYEE_GROUP") ||
        stages[0];

      await prisma.serviceRequest.update({
        where: { id },
        data: {
          formData: JSON.stringify(nextFormData),
          stageFormData: JSON.stringify(beneficiaryStageFormData),
          status: "IN_PROGRESS",
          beneficiaryStatus: "UNDER_REVIEW",
          returnReason: null,
          ...(reviewStage
            ? { currentStageCode: reviewStage.code, currentStageName: reviewStage.nameAr }
            : {}),
        },
      });

      await prisma.requestLog.create({
        data: {
          requestId: id,
          stepIndex: reqRecord.currentStepIndex,
          stepName: currentStep?.name || reqRecord.currentStageName || "إعادة تقديم الطلب",
          stepType: "RESUBMIT",
          actorName: reqRecord.applicantName,
          actorRole: "المستفيد",
          action: "RESUBMITTED",
          comment: comment || "قام المستفيد بتعديل البيانات وإعادة إرسال الطلب.",
        },
      });

      if (reviewStage) {
        await issueAndPersistOutputs({ requestId: id, targetStageCode: reviewStage.code }).catch(
          (err) => console.error("Resubmit output issuance error:", err)
        );
      }
      const refreshed = await prisma.serviceRequest.findUnique({
        where: { id },
        include: { logs: { orderBy: { createdAt: "asc" } } },
      });

      if (reviewStage && refreshed) {
        await dispatchStageNotifications({
          stageId: reviewStage.id,
          stageCode: reviewStage.code,
          stageName: reviewStage.nameAr,
          notificationsJson: reviewStage.notifications,
          request: refreshed,
        }).catch((err) => console.error("Resubmit notification error:", err));
      }

      return NextResponse.json(serializeRequest(refreshed!));
    }

    if (action === "RETRY_WSO2") {
      const advanced = await advanceWorkflow(id);
      if (advanced?.status === "COMPLETED") {
        await issueAndPersistOutputs({ requestId: id, completedAccepted: true }).catch(
          (err) => console.error("Legacy output issuance error:", err)
        );
        const withOutputs = await prisma.serviceRequest.findUnique({
          where: { id },
          include: { logs: { orderBy: { createdAt: "asc" } } },
        });
        return NextResponse.json(serializeRequest(withOutputs!));
      }
      return NextResponse.json(serializeRequest(advanced!));
    }

    return NextResponse.json({ error: "إجراء غير مدعوم" }, { status: 400 });
  } catch (error) {
    console.error("Action error:", error);
    return NextResponse.json({ error: "تعذر تنفيذ الإجراء" }, { status: 400 });
  }
}
