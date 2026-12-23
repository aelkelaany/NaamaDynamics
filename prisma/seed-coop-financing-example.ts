/**
 * مثال كامل: خدمة «تأييد تمويل التعاونيات الزراعية»
 * آمن وقابل لإعادة التشغيل: ينشئ/يحدّث بيانات المثال فقط، ولا يحذف بيانات أخرى.
 * التشغيل من مجلد المشروع: npx.cmd tsx prisma/seed-coop-financing-example.ts
 */
import { PrismaClient } from "@prisma/client";
import { DEFAULT_LETTER_TEMPLATE } from "../src/lib/letter-template";

const prisma = new PrismaClient();
const J = (v: unknown) => JSON.stringify(v);

const SERVICE_CODE = "COOP-FINANCING-ENDORSEMENT";
const WORKFLOW_CODE = "CoopFinancingEndorsementWorkflow";

const formSchema = [
  {
    id: "step-request",
    title: "بيانات الطلب",
    isActive: true,
    sections: [
      {
        id: "sec-coop",
        title: "بيانات التعاونية",
        audience: "APPLICANT",
        procedureLink: { mode: "PROCEDURE", stageCode: "COOP_STUDY", stageNameAr: "بانتظار دراسة الطلب" },
        fields: [
          {
            id: "f-reg",
            key: "registrationNumber",
            label: "رقم التسجيل",
            type: "text",
            required: true,
            validationPreset: "NUMBERS_ONLY",
            validationMessage: "يجب أن يحتوي رقم التسجيل على أرقام فقط.",
            placeholder: "رقم تسجيل التعاونية",
          },
        ],
      },
      {
        id: "sec-license",
        title: "ترخيص المشروع الزراعي التشغيلي",
        audience: "APPLICANT",
        procedureLink: { mode: "PROCEDURE", stageCode: "COOP_STUDY", stageNameAr: "بانتظار دراسة الطلب" },
        fields: [
          {
            id: "f-lic",
            key: "operationalLicenseNumber",
            label: "رقم ترخيص المشروع التشغيلي",
            type: "text",
            required: true,
            placeholder: "رقم الترخيص الصادر من الوزارة",
            helperText: "يُتحقق من الرقم مع إدارة التراخيص الزراعية، ولا يمكن الانتقال دون نجاح التحقق.",
          },
          {
            id: "f-lic-result",
            key: "licenseVerificationResult",
            label: "بطاقة ترخيص مشروع زراعي (تشغيلي) — نتيجة التحقق",
            type: "integration_display",
            required: true,
            readonlySourceType: "WSO2",
            integrationEndpoint: "/agricultural-licenses/verify",
            integrationResponsePath: "data.cardText",
            integrationTriggerFieldKey: "operationalLicenseNumber",
          },
        ],
      },
      {
        id: "sec-funder",
        title: "الجهة التمويلية",
        audience: "APPLICANT",
        procedureLink: { mode: "PROCEDURE", stageCode: "COOP_STUDY", stageNameAr: "بانتظار دراسة الطلب" },
        fields: [
          {
            id: "f-funder",
            key: "fundingEntity",
            label: "الجهة التمويلية",
            type: "select",
            required: true,
            options: ["صندوق التنمية الزراعي", "بنك التنمية الاجتماعية"],
            validationMessage: "هذا الحقل إلزامي، يرجى إدخال الجهة التمويلية.",
          },
        ],
      },
    ],
  },
  {
    id: "step-attachments",
    title: "المرفقات",
    isActive: true,
    sections: [
      {
        id: "sec-files",
        title: "المرفقات (PDF فقط)",
        audience: "APPLICANT",
        procedureLink: { mode: "PROCEDURE", stageCode: "COOP_STUDY", stageNameAr: "بانتظار دراسة الطلب" },
        fields: [
          { id: "f-cert", key: "coopRegistrationCertificate", label: "شهادة تسجيل التعاونية", type: "file", required: true, attachmentAccess: "BOTH", validationMessage: "يرجى إرفاق شهادة تسجيل التعاونية." },
          { id: "f-study", key: "marketGapStudy", label: "دراسة الفجوة السوقية والاحتياج المناطقي للمشروع", type: "file", required: true, attachmentAccess: "BOTH", validationMessage: "يرجى إرفاق دراسة الفجوة السوقية والاحتياج المناطقي للمشروع." },
        ],
      },
    ],
  },
];

const stageFormStudy = [
  { id: "sf-project", key: "projectName", label: "اسم المشروع", type: "text", required: true, visibleToBeneficiary: false },
  { id: "sf-location", key: "projectLocation", label: "موقع المشروع", type: "text", required: true, visibleToBeneficiary: false, readOnly: true, prefillFrom: "licenseVerificationResult" },
  { id: "sf-lic-no", key: "licenseNumber", label: "رقم الترخيص التشغيلي", type: "text", required: true, visibleToBeneficiary: false, readOnly: true, prefillFrom: "operationalLicenseNumber" },
  { id: "sf-lic-date", key: "licenseDate", label: "تاريخ الترخيص التشغيلي", type: "text", required: true, visibleToBeneficiary: false, readOnly: true, prefillFrom: "licenseVerificationResult" },
  { id: "sf-addressee", key: "addresseeTitle", label: "المسمى الوظيفي للمخاطب", type: "text", required: true, visibleToBeneficiary: false },
  { id: "sf-recommendation", key: "recommendation", label: "التوصية", type: "textarea", required: true, visibleToBeneficiary: false },
];

const stageFormBeneficiary = [
  { id: "bf-reply", key: "beneficiaryReply", label: "رد المستفيد / التوضيح المطلوب", type: "textarea", required: true, visibleToBeneficiary: true, placeholder: "اكتب الرد على الاستفسار أو توضيح الاستكمال المطلوب..." },
  { id: "bf-attachment", key: "beneficiaryExtraAttachment", label: "مرفق إضافي (PDF)", type: "file", required: false, visibleToBeneficiary: true },
];

function notifyEmployee(stageLabel: string) {
  return J([
    {
      id: `n-emp-${stageLabel}`,
      enabled: true,
      recipientType: "STAGE_GROUP",
      channels: ["EMAIL", "SMS"],
      titleTemplate: "ورد طلب جديد — {{stage.name}}",
      bodyTemplate: "ورد الطلب رقم {{request.requestNumber}} — {{stage.name}}.",
    },
  ]);
}
function notifyBeneficiary(id: string, title: string, body: string) {
  return J([
    {
      id,
      enabled: true,
      recipientType: "BENEFICIARY",
      channels: ["EMAIL"],
      titleTemplate: title,
      bodyTemplate: body,
    },
  ]);
}

async function main() {
  // مجموعات الأدوار الثلاثة + أعضاء مثال
  const groupsDef = [
    { code: "COOP_STUDY_OFFICERS", nameAr: "إدارة التعاونيات الزراعية", username: "coop.officer.example", displayName: "موظف دراسة (مثال)" },
    { code: "COOP_GM", nameAr: "مدير عام الإدارة العامة للتسويق والجمعيات التعاونية الزراعية", username: "coop.gm.example", displayName: "مدير عام (مثال)" },
    { code: "AGRICULTURE_DEPUTY", nameAr: "وكيل الوزارة للزراعة", username: "agriculture.deputy.example", displayName: "وكيل الوزارة للزراعة (مثال)" },
  ];
  const groups: Record<string, { id: string }> = {};
  for (const g of groupsDef) {
    const group = await prisma.employeeGroup.upsert({
      where: { code: g.code },
      update: { nameAr: g.nameAr, isActive: true },
      create: { code: g.code, nameAr: g.nameAr, scope: "DEPARTMENT" },
    });
    groups[g.code] = group;
    await prisma.groupMember.upsert({
      where: { groupId_username: { groupId: group.id, username: g.username } },
      update: { displayName: g.displayName, isActive: true },
      create: { groupId: group.id, username: g.username, displayName: g.displayName },
    });
  }

  // موصل التحقق من الترخيص (محاكاة داخلية حتى يتوفر عقد إدارة التراخيص الزراعية)
  const existingConnector = await prisma.wso2Connector.findFirst({
    where: { endpointPath: "/agricultural-licenses/verify" },
  });
  const connectorData = {
    name: "إدارة التراخيص الزراعية — التحقق من الترخيص التشغيلي",
    description: "التحقق من ترخيص المشروع الزراعي التشغيلي واسترجاع بيانات المستثمر والمشروع والموقع وملكية الأراضي والإحداثيات.",
    baseUrl: "INTERNAL_MOCK",
    endpointPath: "/agricultural-licenses/verify",
    httpMethod: "POST",
    authType: "NONE",
    authConfig: "{}",
    requestTemplate: J({ licenseNumber: "{{form.operationalLicenseNumber}}" }),
    responseMapping: J([{ sourcePath: "data.message", targetKey: "licenseVerificationResult", label: "نتيجة التحقق" }]),
    isActive: true,
  };
  if (existingConnector) {
    await prisma.wso2Connector.update({ where: { id: existingConnector.id }, data: connectorData });
  } else {
    await prisma.wso2Connector.create({ data: connectorData });
  }

  // مسار الاعتماد
  const workflow = await prisma.workflow.upsert({
    where: { code: WORKFLOW_CODE },
    update: { nameAr: "مسار تأييد تمويل التعاونيات الزراعية", isActive: true },
    create: {
      code: WORKFLOW_CODE,
      nameAr: "مسار تأييد تمويل التعاونيات الزراعية",
      description: "دراسة إدارة التعاونيات، توصية المدير العام، اعتماد وكيل الوزارة للزراعة.",
    },
  });

  const stagesDef = [
    // بداية المسار عند المستفيد: إدخال الطلب (تقديم / حفظ مسودة / إلغاء)
    { code: "COOP_ENTRY", order: 1, nameAr: "إدخال الطلب", actorType: "APPLICANT", isStart: true, isEnd: false, beneficiaryStatus: "DRAFT", allowApplicantCancel: true, stageFormSchema: "[]", notifications: "[]", group: null },
    { code: "COOP_STUDY", order: 2, nameAr: "بانتظار دراسة الطلب", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW", stageFormSchema: J(stageFormStudy), stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "BOTH", actionCode: "RAISE_RECOMMENDATION" }), notifications: notifyEmployee("study"), group: "COOP_STUDY_OFFICERS" },
    { code: "COOP_RECOMMENDATION", order: 3, nameAr: "بانتظار رفع التوصية", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW", stageFormSchema: "[]", stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "PROCEDURE" }), notifications: notifyEmployee("recommendation"), group: "COOP_GM" },
    { code: "COOP_FINAL_APPROVAL", order: 4, nameAr: "بانتظار الاعتماد النهائي", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW", stageFormSchema: "[]", stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "PROCEDURE" }), notifications: notifyEmployee("approval"), group: "AGRICULTURE_DEPUTY" },
    { code: "ReturnedForUpdate", order: 5, nameAr: "معاد للتعديل لدى المستفيد", actorType: "APPLICANT", isStart: false, isEnd: false, beneficiaryStatus: "RETURNED_TO_BENEFICIARY", allowApplicantCancel: true, stageFormSchema: J(stageFormBeneficiary), stageFormSettings: J({ filler: "BENEFICIARY", audience: "APPLICANT", fillTiming: "AT_STAGE", formType: "STAGE" }), notifications: notifyBeneficiary("n-returned", "طلبك أُعيد لاستكمال النواقص", "طلبك رقم {{request.requestNumber}} أُعيد لاستكمال النواقص: {{request.returnReason}}"), group: null },
    { code: "ApprovedCompleted", order: 6, nameAr: "مكتمل — صدر خطاب التأييد", actorType: "SYSTEM", isStart: false, isEnd: true, beneficiaryStatus: "COMPLETED", stageFormSchema: "[]", notifications: notifyBeneficiary("n-approved", "صدر خطاب تأييد التمويل", "صدر خطاب تأييد التمويل لطلبك رقم {{request.requestNumber}}، ويمكنك تحميله من طلباتي."), group: null },
    { code: "RejectedFinal", order: 7, nameAr: "مرفوض", actorType: "SYSTEM", isStart: false, isEnd: true, beneficiaryStatus: "COMPLETED", stageFormSchema: "[]", notifications: notifyBeneficiary("n-rejected", "تم رفض طلبك", "تم رفض طلبك رقم {{request.requestNumber}}. السبب: {{request.finalDecisionMessage}}"), group: null },
    { code: "CancelledFinal", order: 8, nameAr: "ملغى من المستفيد", actorType: "APPLICANT", isStart: false, isEnd: true, beneficiaryStatus: "CANCELLED", stageFormSchema: "[]", notifications: notifyBeneficiary("n-cancelled", "تم إلغاء طلبك", "ألغيت طلبك رقم {{request.requestNumber}} بنجاح."), group: null },
  ];

  const stages: Record<string, { id: string }> = {};
  for (const s of stagesDef) {
    const { group, ...data } = s;
    const stage = await prisma.workflowStage.upsert({
      where: { workflowId_code: { workflowId: workflow.id, code: s.code } },
      update: { ...data, workflowId: workflow.id, isActive: true },
      create: { ...data, workflowId: workflow.id },
    });
    stages[s.code] = stage;
    if (group) {
      await prisma.stageActor.upsert({
        where: { stageId_groupId: { stageId: stage.id, groupId: groups[group].id } },
        update: {},
        create: { stageId: stage.id, groupId: groups[group].id },
      });
    }
  }

  // الانتقالات: تُعاد كتابتها لهذا المسار فقط حتى لا تتكرر عند إعادة التشغيل
  await prisma.stageTransition.deleteMany({
    where: { fromStage: { workflowId: workflow.id } },
  });
  const transitions = [
    // إجراءات المستفيد في مرحلة إدخال الطلب
    { from: "COOP_ENTRY", order: 1, actionCode: "SUBMIT", actionNameAr: "تقديم الطلب", actionColor: "green", toStageCode: "COOP_STUDY", toStageNameAr: "بانتظار دراسة الطلب", group: null },
    { from: "COOP_ENTRY", order: 2, actionCode: "SAVE_DRAFT", actionNameAr: "حفظ مسودة", actionColor: "slate", toStageCode: "COOP_ENTRY", toStageNameAr: "إدخال الطلب", group: null },
    { from: "COOP_ENTRY", order: 3, actionCode: "CANCEL_BY_BENEFICIARY", actionNameAr: "إلغاء الطلب", actionColor: "red", toStageCode: "CancelledFinal", toStageNameAr: "ملغى من المستفيد", group: null },
    { from: "COOP_STUDY", order: 1, actionCode: "RAISE_RECOMMENDATION", actionNameAr: "رفع الطلب للتوصية", actionColor: "green", toStageCode: "COOP_RECOMMENDATION", toStageNameAr: "بانتظار رفع التوصية", group: "COOP_STUDY_OFFICERS" },
    { from: "COOP_STUDY", order: 2, actionCode: "RETURN", actionNameAr: "إعادة الطلب للمستفيد", actionColor: "amber", toStageCode: "ReturnedForUpdate", toStageNameAr: "معاد للتعديل لدى المستفيد", group: "COOP_STUDY_OFFICERS" },
    { from: "COOP_STUDY", order: 3, actionCode: "REJECT", actionNameAr: "رفض الطلب", actionColor: "red", toStageCode: "RejectedFinal", toStageNameAr: "مرفوض", group: "COOP_STUDY_OFFICERS" },
    { from: "COOP_RECOMMENDATION", order: 1, actionCode: "RAISE_APPROVAL", actionNameAr: "رفع الطلب للاعتماد", actionColor: "green", toStageCode: "COOP_FINAL_APPROVAL", toStageNameAr: "بانتظار الاعتماد النهائي", group: "COOP_GM" },
    { from: "COOP_RECOMMENDATION", order: 2, actionCode: "RETURN_TO_STUDY", actionNameAr: "إعادة الطلب لإدارة التعاونيات الزراعية", actionColor: "amber", toStageCode: "COOP_STUDY", toStageNameAr: "بانتظار دراسة الطلب", group: "COOP_GM" },
    { from: "COOP_RECOMMENDATION", order: 3, actionCode: "REJECT", actionNameAr: "رفض الطلب", actionColor: "red", toStageCode: "RejectedFinal", toStageNameAr: "مرفوض", group: "COOP_GM" },
    { from: "COOP_FINAL_APPROVAL", order: 1, actionCode: "APPROVE", actionNameAr: "اعتماد الطلب وخطاب التأييد", actionColor: "green", toStageCode: "ApprovedCompleted", toStageNameAr: "مكتمل — صدر خطاب التأييد", group: "AGRICULTURE_DEPUTY" },
    { from: "COOP_FINAL_APPROVAL", order: 2, actionCode: "RETURN_TO_GM", actionNameAr: "إعادة الطلب لمدير عام الإدارة العامة للتسويق والجمعيات التعاونية الزراعية", actionColor: "amber", toStageCode: "COOP_RECOMMENDATION", toStageNameAr: "بانتظار رفع التوصية", group: "AGRICULTURE_DEPUTY" },
    { from: "COOP_FINAL_APPROVAL", order: 3, actionCode: "REJECT", actionNameAr: "رفض الطلب", actionColor: "red", toStageCode: "RejectedFinal", toStageNameAr: "مرفوض", group: "AGRICULTURE_DEPUTY" },
    // إعادة الإرسال من المستفيد تعود لمرحلة الدراسة (أول انتقال نشط من مرحلة الإعادة)
    { from: "ReturnedForUpdate", order: 2, actionCode: "CANCEL_BY_BENEFICIARY", actionNameAr: "إلغاء الطلب", actionColor: "red", toStageCode: "CancelledFinal", toStageNameAr: "ملغى من المستفيد", group: null },
    { from: "ReturnedForUpdate", order: 1, actionCode: "RESUBMIT_TO_STUDY", actionNameAr: "إعادة إرسال الطلب للدراسة", actionColor: "green", toStageCode: "COOP_STUDY", toStageNameAr: "بانتظار دراسة الطلب", group: null },
  ];
  for (const t of transitions) {
    await prisma.stageTransition.create({
      data: {
        fromStageId: stages[t.from].id,
        order: t.order,
        actionCode: t.actionCode,
        actionNameAr: t.actionNameAr,
        actionColor: t.actionColor,
        toStageCode: t.toStageCode,
        toStageNameAr: t.toStageNameAr,
        requiresComment: Boolean(t.group), // الملاحظات إلزامية في كل إجراء موظف
        allowedGroupIds: J(t.group ? [groups[t.group].id] : []),
        isActive: true,
      },
    });
  }

  // الخدمة
  const serviceData = {
    name: "تأييد تمويل التعاونيات الزراعية",
    nameEn: "Agricultural Cooperative Financing Endorsement",
    description:
      "خدمة إلكترونية تتيح للتعاونية الزراعية، من خلال مفوَّضها، تقديم طلب للحصول على خطاب تأييد لتمويل مشروعها الزراعي من صندوق التنمية الزراعي أو بنك التنمية الاجتماعية.",
    overview:
      "يمر الطلب بدراسة إدارة التعاونيات الزراعية، ثم رفع التوصية من مدير عام الإدارة العامة للتسويق والجمعيات التعاونية الزراعية، ثم الاعتماد النهائي من وكيل الوزارة للزراعة. وعند الاعتماد يصدر خطاب التأييد إلكترونيًا موثّقًا برمز استجابة سريعة.",
    processingMechanism: "دراسة إدارة التعاونيات الزراعية، ثم توصية المدير العام، ثم اعتماد وكيل الوزارة للزراعة وإصدار خطاب التأييد.",
    beneficiaryTypes: J(["BUSINESS"]),
    beneficiarySubTypes: "تعاونية زراعية عبر مفوَّضها",
    tags: J(["تعاونيات زراعية", "تمويل", "خطاب تأييد"]),
    tagsEn: J(["agricultural cooperatives", "financing", "endorsement letter"]),
    slaDuration: "غير محددة في الوثيقة",
    responseTime: "غير محددة في الوثيقة",
    fees: "غير مذكورة في الوثيقة",
    serviceLanguage: "العربية",
    sectorName: "الزراعة",
    classification: "الجمعيات التعاونية الزراعية",
    requiredDocs: J(["شهادة تسجيل التعاونية", "دراسة الفجوة السوقية والاحتياج المناطقي للمشروع"]),
    attachments: J([
      { descriptionAr: "شهادة تسجيل التعاونية", descriptionEn: "Cooperative registration certificate", sortOrder: 1, isActive: true, isRequired: true },
      { descriptionAr: "دراسة الفجوة السوقية والاحتياج المناطقي للمشروع", descriptionEn: "Market gap and regional need study", sortOrder: 2, isActive: true, isRequired: true },
    ]),
    terms: J([
      { descriptionAr: "توضح الاتفاقية الشروط والأحكام والمتطلبات الأساسية التي تخص الخدمة ولتقديم على الخدمة والحصول عليها يتطلب الالتزام بهذه الاتفاقية", descriptionEn: "", sortOrder: 1, link: "", isActive: true },
      { descriptionAr: "1. تهدف اتفاقية مستوى الخدمات الإلكترونية إلى توضيح وبيان مدى جودة مستوى الخدمات المقدمة من خلال الأنظمة والخدمات المتنوعة؛ والحقوق والواجبات لكل من وزارة البيئة والمياه والزراعة والمستفيد.", descriptionEn: "", sortOrder: 2, link: "", isActive: true },
      { descriptionAr: "2. وتُعد هذه الاتفاقية بمثابة اتفاق صريح وواضح بين الوزارة وبين كل من يتعامل معها، سواء علم بالاتفاقية أو لم يعلم بها.", descriptionEn: "", sortOrder: 3, link: "", isActive: true },
      { descriptionAr: "3. ولذا يعدُّ مجرد الحصول على أي خدمة من الخدمات المشمولة بهذه الاتفاقية، موافقة ضمنية وصريحة من طرف الحاصلين على تلك الخدمات، على جميع ما ورد في هذه الاتفاقية، دون إجحاف بأي اتفاقيات أخرى قد تشملها عملية تقديم تلك الخدمة.", descriptionEn: "", sortOrder: 4, link: "", isActive: true },
      { descriptionAr: "4. تلتزم إدارة بوابة وزارة البيئة والمياه والزراعة بتوفير الخدمات الإلكترونية متاحة خلال جميع أيام الأسبوع لتشمل حتى أيام العطل والإجازات.", descriptionEn: "", sortOrder: 5, link: "", isActive: true },
      { descriptionAr: "5. يتم التعامل مع طلبات المستفيدين بعدالة وسرية، والرد بما يلزم عبر النظام ومن خلال الرسائل النصية أو البريد الإلكتروني بحسب الحاجة ونوع الخدمة.", descriptionEn: "", sortOrder: 6, link: "", isActive: true },
      { descriptionAr: "6. تتيح البوابة الإلكترونية تسجيل حساب للمستخدم؛ يمكنه من خلاله تقديم طلبات الاستفادة من الخدمات والأنظمة والتطبيقات التي تقدمها الوزارة عبر البوابة الإلكترونية، كما يمكنه متابعة رسائله ومراحلها من خلال حسابه.", descriptionEn: "", sortOrder: 7, link: "", isActive: true },
      { descriptionAr: "7. يجب أن يكون التسجيل مطابقاً لأساس الهوية، وأن تكون البيانات المدخلة صحيحة، علماً بأن عدم صحة البيانات المدخلة أو المرفقة يؤدي إلى استبعاد الطلب.", descriptionEn: "", sortOrder: 8, link: "", isActive: true },
    ]),
    serviceSteps: J([
      { descriptionAr: "تقديم الطلب عبر نموذج من خمس خطوات", descriptionEn: "Submit via a five-step form", sortOrder: 1, isActive: true },
      { descriptionAr: "دراسة الطلب من إدارة التعاونيات الزراعية", descriptionEn: "Study by the Agricultural Cooperatives Department", sortOrder: 2, isActive: true },
      { descriptionAr: "رفع التوصية من المدير العام", descriptionEn: "Recommendation by the Director General", sortOrder: 3, isActive: true },
      { descriptionAr: "الاعتماد النهائي من وكيل الوزارة للزراعة وإصدار الخطاب", descriptionEn: "Final approval and letter issuance", sortOrder: 4, isActive: true },
    ]),
    formSchema: J(formSchema),
    workflowSteps: J([]),
    workflowId: workflow.id,
    issueCertificate: true,
    letterTemplate: J(DEFAULT_LETTER_TEMPLATE),
    eligibilityRules: J({
      generalRules: [
        { ruleCode: "CONCURRENT_IN_PROGRESS_POLICY", enabled: true, allowConcurrentInProgress: false },
        { ruleCode: "MULTIPLE_DRAFTS_POLICY", enabled: true, allowMultipleDrafts: false },
      ],
    }),
    status: "PUBLISHED",
    isActive: true,
    prodPublished: true,
  };
  const service = await prisma.service.upsert({
    where: { code: SERVICE_CODE },
    update: serviceData,
    create: { code: SERVICE_CODE, ...serviceData },
  });

  // طلبا مثال ثابتا الأرقام حتى لا يتكررا عند إعادة التشغيل
  const year = new Date().getFullYear();
  const applicant = {
    applicantName: "مفوَّض تعاونية الواحة الزراعية (مثال)",
    applicantNationalId: "1000000001",
    applicantType: "BUSINESS",
    applicantEmail: "coop.example@example.sa",
    applicantPhone: "0500000001",
    applicantOrgName: "تعاونية الواحة الزراعية (مثال)",
    applicantCrNumber: "7000000001",
    applicantAddress: "العنوان الوطني (مثال)",
  };
  const formData = {
    agreementAccepted: true,
    registrationNumber: "12345",
    operationalLicenseNumber: "LIC-EXAMPLE-001",
    licenseVerificationResult: "تم التحقق من رقم الترخيص بنجاح (مثال)",
    fundingEntity: "صندوق التنمية الزراعي",
    coopRegistrationCertificate: "شهادة-تسجيل-التعاونية-مثال.pdf",
    marketGapStudy: "دراسة-الفجوة-السوقية-مثال.pdf",
  };
  const stageFormData = {
    COOP_STUDY: {
      stageCode: "COOP_STUDY",
      stageName: "بانتظار دراسة الطلب",
      actorName: "موظف دراسة (مثال)",
      submittedAt: new Date().toISOString(),
      fields: [
        { key: "projectName", label: "اسم المشروع", type: "text", value: "مشروع إنتاج التمور (مثال)", visibleToBeneficiary: false },
        { key: "projectLocation", label: "موقع المشروع", type: "text", value: "منطقة الرياض — محافظة الخرج (مثال)", visibleToBeneficiary: false },
        { key: "licenseNumber", label: "رقم الترخيص التشغيلي", type: "text", value: "LIC-EXAMPLE-001", visibleToBeneficiary: false },
        { key: "licenseDate", label: "تاريخ الترخيص التشغيلي", type: "text", value: `${year}-01-15`, visibleToBeneficiary: false },
        { key: "addresseeTitle", label: "المسمى الوظيفي للمخاطب", type: "text", value: "الرئيس التنفيذي لصندوق التنمية الزراعي", visibleToBeneficiary: false },
        { key: "recommendation", label: "التوصية", type: "textarea", value: "توصي إدارة التعاونيات الزراعية بتأييد تمويل المشروع (مثال).", visibleToBeneficiary: false },
      ],
    },
  };

  async function upsertExampleRequest(opts: {
    requestNumber: string;
    status: string;
    beneficiaryStatus: string;
    currentStageCode: string;
    currentStageName: string;
    returnReason?: string | null;
    certificateNumber?: string | null;
    logs: Array<{ stepName: string; stepType: string; actorName: string; actorRole: string; action: string; comment: string }>;
  }) {
    const data = {
      serviceId: service.id,
      serviceName: service.name,
      serviceVersion: service.version,
      ...applicant,
      formData: J(formData),
      formSchemaSnapshot: J(formSchema),
      workflowSnapshot: J([]),
      stageFormData: J(stageFormData),
      currentStageCode: opts.currentStageCode,
      currentStageName: opts.currentStageName,
      status: opts.status,
      beneficiaryStatus: opts.beneficiaryStatus,
      returnReason: opts.returnReason ?? null,
      finalOutcomeLabel: opts.status === "COMPLETED" ? "مقبول" : null,
      certificateNumber: opts.certificateNumber ?? null,
      certificateIssuedAt: opts.certificateNumber ? new Date() : null,
      certificateExpiresAt: opts.certificateNumber
        ? new Date(new Date().setFullYear(year + 1))
        : null,
      letterTemplateSnapshot: opts.certificateNumber
        ? J({
            template: DEFAULT_LETTER_TEMPLATE,
            data: {
              projectName: "مشروع إنتاج التمور (مثال)",
              projectLocation: "منطقة الرياض — محافظة الخرج (مثال)",
              licenseNumber: "LIC-EXAMPLE-001",
              licenseDate: `${year}-01-15`,
              addresseeTitle: "الرئيس التنفيذي لصندوق التنمية الزراعي",
              recommendation: "توصي إدارة التعاونيات الزراعية بتأييد تمويل المشروع (مثال).",
              coopName: applicant.applicantOrgName,
              registrationNumber: formData.registrationNumber,
              crNumber: applicant.applicantCrNumber,
              fundingEntity: formData.fundingEntity,
              requestNumber: opts.requestNumber,
              serviceName: service.name,
            },
          })
        : "",
    };
    const req = await prisma.serviceRequest.upsert({
      where: { requestNumber: opts.requestNumber },
      update: data,
      create: { requestNumber: opts.requestNumber, ...data },
    });
    // سجلات وإشعارات المثال فقط تُعاد كتابتها حتى لا تتضاعف
    await prisma.requestLog.deleteMany({ where: { requestId: req.id } });
    await prisma.notificationLog.deleteMany({ where: { requestId: req.id } });
    for (const [i, log] of opts.logs.entries()) {
      await prisma.requestLog.create({
        data: { requestId: req.id, stepIndex: i, ...log },
      });
    }
    return req;
  }

  const completed = await upsertExampleRequest({
    requestNumber: "COOP-EXAMPLE-001",
    status: "COMPLETED",
    beneficiaryStatus: "COMPLETED",
    currentStageCode: "ApprovedCompleted",
    currentStageName: "مكتمل — صدر خطاب التأييد",
    certificateNumber: `${year}000001`,
    logs: [
      { stepName: "إدخال الطلب", stepType: "SUBMIT", actorName: applicant.applicantName, actorRole: "المستفيد", action: "SUBMITTED", comment: "تم تقديم طلب المثال والموافقة على اتفاقية الاستخدام." },
      { stepName: "بانتظار دراسة الطلب", stepType: "HUMAN", actorName: "موظف دراسة (مثال)", actorRole: "إدارة التعاونيات الزراعية", action: "RAISE_RECOMMENDATION", comment: "اكتملت الدراسة واستُكملت بيانات الخطاب والتوصية (مثال)." },
      { stepName: "بانتظار رفع التوصية", stepType: "HUMAN", actorName: "مدير عام (مثال)", actorRole: "مدير عام الإدارة العامة للتسويق والجمعيات التعاونية الزراعية", action: "RAISE_APPROVAL", comment: "أوصي باعتماد الطلب وإصدار خطاب التأييد (مثال)." },
      { stepName: "بانتظار الاعتماد النهائي", stepType: "HUMAN", actorName: "وكيل الوزارة للزراعة (مثال)", actorRole: "وكيل الوزارة للزراعة", action: "APPROVE", comment: `اعتمد الطلب وصدر خطاب التأييد رقم ${year}000001 (مثال).` },
    ],
  });

  const returned = await upsertExampleRequest({
    requestNumber: "COOP-EXAMPLE-002",
    status: "RETURNED_FOR_EDIT",
    beneficiaryStatus: "RETURNED_TO_BENEFICIARY",
    currentStageCode: "ReturnedForUpdate",
    currentStageName: "معاد للتعديل لدى المستفيد",
    returnReason: "يرجى تحديث دراسة الفجوة السوقية وإعادة إرفاقها (مثال).",
    logs: [
      { stepName: "إدخال الطلب", stepType: "SUBMIT", actorName: applicant.applicantName, actorRole: "المستفيد", action: "SUBMITTED", comment: "تم تقديم طلب المثال الثاني." },
      { stepName: "بانتظار دراسة الطلب", stepType: "HUMAN", actorName: "موظف دراسة (مثال)", actorRole: "إدارة التعاونيات الزراعية", action: "RETURN", comment: "يرجى تحديث دراسة الفجوة السوقية وإعادة إرفاقها (مثال)." },
    ],
  });

  console.log("تم زرع مثال خدمة تأييد تمويل التعاونيات الزراعية بنجاح.");
  console.log(`الخدمة: ${service.name} (${service.code}) — المعرف: ${service.id}`);
  console.log(`طلب مكتمل: ${completed.requestNumber} — رقم الخطاب: ${completed.certificateNumber}`);
  console.log(`طلب معاد للتعديل: ${returned.requestNumber}`);
  console.log("روابط للعرض بعد تشغيل الخادم:");
  console.log(`- بطاقة الخدمة: http://localhost:3000/services/${service.id}`);
  console.log(`- التقديم: http://localhost:3000/services/${service.id}/apply`);
  console.log(`- إعداد الخدمة: http://localhost:3000/admin/services/${service.id}`);
  console.log(`- الطلب المكتمل: http://localhost:3000/requests/${completed.id}`);
  console.log(`- الخطاب: http://localhost:3000/requests/${completed.id}/certificate`);
  console.log(`- التحقق: http://localhost:3000/verify/${completed.certificateNumber}`);
  console.log(`- الطلب المعاد: http://localhost:3000/requests/${returned.id}`);
}

main()
  .catch((e) => {
    console.error("فشل زرع المثال:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
