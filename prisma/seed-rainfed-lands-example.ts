/**
 * مثال كامل: خدمة «التقديم على الأراضي الزراعية البعلية»
 * وفق وثيقة تحليل الخدمة إصدار 0 (مسودة) بتاريخ 21/12/2026:
 * تنبيه: الوثيقة تقول سعودي فقط وعمر 21، واعتمد Ahmed شفهيًا في 2026-12-22
 * السماح بالقبائل النازحة فقط مع بقاء العمر 21: سعودي أو قبائل نازحة، عمر 21 للجميع.
 * آمن وقابل لإعادة التشغيل: ينشئ/يحدّث بيانات المثال فقط، ولا يحذف بيانات أخرى.
 * التشغيل من مجلد المشروع: npx.cmd tsx prisma/seed-rainfed-lands-example.ts
 *
 * تقريبات بسبب غياب قدرات في المنصة (موثقة أيضًا عند مواضعها):
 * 1) لا يوجد كيان «إعلان/مخططات/حملة» في المنصة: مسؤول الإعلانات مجموعة فقط بلا
 *    شاشات إعلان، وبيانات الإعلان في نموذج التقديم مثال نصي واحد للاطلاع فقط،
 *    وخيارات حقل «المخطط» في الفرز قائمة ثابتة من مخططات ذلك الإعلان المثال.
 *    ولا توجد طريقة تفعيل/فترة تقديم ملزمة، ولا أولوية/فحص استفادة سابقة،
 *    ولا بحث حملات/تصدير كما في الوثيقة.
 * 2) لا توجد حالة مستفيد مستقلة «موافقة مبدئية» (الحالات: UNDER_REVIEW وغيرها)،
 *    ولا إظهار/إخفاء للإجراءات حسب حالة الطلب: زرا «اعتماد مبدئي» و«اعتماد الطلب»
 *    ظاهران معًا في الفرز، فترتيبهما غير مُلزَم آليًا، ورقم الموافقة لا يصدر عند
 *    الاعتماد المبدئي كما في الوثيقة؛ رقم الشهادة/الموافقة يصدر عند الاكتمال فقط.
 * 3) الإشعارات مرتبطة بدخول المرحلة لا بالإجراء (dispatchStageNotifications عند
 *    الانتقال لمرحلة الهدف وعند التقديم لمرحلة الفرز)، فوضعت كل رسالة في أقرب
 *    مرحلة ممكنة؛ التفاصيل عند تعريف المراحل. ومتغيرات القالب المتاحة لا تشمل
 *    اسم المخطط ولا سبب الرفض إلا عبر finalDecisionMessage.
 * 4) لا قاعدة أهلية للعنوان الوطني/منطقة الإعلان، ولا تحقق من وقوع موقع الجهاز
 *    داخل حدود منطقة الإعلان: حقل map إلزامي مدعوم فعليًا (زر «موقعي» من موقع
 *    الجهاز والتحقق الخادمي من الإحداثيات)، لكن الخريطة تسمح أيضًا بالنقر
 *    والإدخال اليدوي، خلاف «تُحدَّد تلقائيًا دون تعديل» في الوثيقة.
 * 5) حقول المرحلة لا تدعم قيمة افتراضية ولا اختيارًا متعددًا ولا إلزامًا شرطيًا
 *    عند «أخرى»: نوع المحاصيل اختيار واحد بلا افتراضي «قمح - شعير» (مذكور في
 *    التلميح)، وحقلا «المحصول الآخر» و«توضيح حالة الحرث» اختياريان مع تنبيه
 *    بإلزاميتهما عند «أخرى»، وملفا المراقبة إلزاميان دائمًا دون استثناء «أخرى».
 * 6) قالب الخطاب: متغيرات المتن المعروفة للمنصة محدودة (LETTER_VARIABLES) ولا
 *    تشمل حقول الأرض، فمتغيرات الحقول في المتن تبقى حرفيًا عند الطباعة حتى
 *    تُضاف للمنصة ولقطة بيانات الخطاب. والديباجة والبنود ثانيًا–رابعًا والموسم
 *    ورقم/تاريخ خطاب الإعلان لا توجد ككيان إعلان تؤخذ منه. وصفحة الشهادة العامة
 *    لا تعرض متن القالب أصلًا (فرع خطاب التعاونيات فقط يستخدمه).
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const J = (v: unknown) => JSON.stringify(v);

const SERVICE_CODE = "RAINFED-LANDS-APPLICATION";
const WORKFLOW_CODE = "RainfedLandsApplicationWorkflow";

// إعلان مثال واحد (لا كيان إعلان في المنصة) — كل قيمه موضحة أنها مثال
const EXAMPLE_ANNOUNCEMENT = {
  number: "RAINFED-AD-EXAMPLE-001 (مثال)",
  region: "منطقة الرياض (مثال)",
  activity: "زراعة بعلية موسمية",
  period: "فترة التقديم المحددة في الإعلان (مثال)",
};
const EXAMPLE_PLANS = [
  "مخطط بعلية مثال (1) — منطقة الرياض (مثال) / محافظة مثال / مركز مثال",
  "مخطط بعلية مثال (2) — منطقة الرياض (مثال) / محافظة مثال / مركز مثال",
];

const formSchema = [
  {
    id: "step-request",
    title: "بيانات الطلب",
    isActive: true,
    sections: [
      {
        id: "sec-announcement",
        title: "بيانات الإعلان ومخططاته — للاطلاع فقط (مثال)",
        // الوثيقة: يُحدَّد الإعلان تلقائيًا حسب منطقة العنوان الوطني وتُعرض
        // مخططاته ومرفقاته للاطلاع فقط دون اختيار مخطط. لا كيان إعلان ولا نوع
        // حقل ثابت للقراءة فقط في المنصة، فالبيانات نص في الوصف وحقول نصية
        // اختيارية بعناوين موضحة أنها مثال، ولا يُطلب من المستفيد اختيار مخطط.
        description:
          "يُحدَّد الإعلان تلقائيًا حسب منطقة المستفيد في العنوان الوطني، وتُعرض مخططاته للاطلاع فقط دون اختيار مخطط. بيانات الإعلان التالية مثال واحد لعدم وجود كيان إعلان في المنصة: " +
          `رقم الإعلان: ${EXAMPLE_ANNOUNCEMENT.number}، المنطقة: ${EXAMPLE_ANNOUNCEMENT.region}، النشاط: ${EXAMPLE_ANNOUNCEMENT.activity}، فترة التقديم: ${EXAMPLE_ANNOUNCEMENT.period}. ` +
          `مخططات الإعلان (للاطلاع فقط): ${EXAMPLE_PLANS.join("؛ ")}. ` +
          "لا مرفقات إعلان في هذا المثال؛ الوثيقة تتيح مرفقات إعلان للتحميل والاطلاع فقط.",
        audience: "APPLICANT",
        fields: [
          { id: "f-ad-number", key: "announcementNumber", label: "رقم الإعلان — للاطلاع فقط (مثال)", type: "text", required: false, placeholder: EXAMPLE_ANNOUNCEMENT.number, helperText: "يُحدَّد الإعلان تلقائيًا حسب منطقة المستفيد في العنوان الوطني (مثال لعدم وجود كيان إعلان)." },
          { id: "f-ad-region", key: "announcementRegion", label: "منطقة الإعلان — للاطلاع فقط (مثال)", type: "text", required: false, placeholder: EXAMPLE_ANNOUNCEMENT.region },
          { id: "f-ad-activity", key: "announcementActivity", label: "نشاط الإعلان — للاطلاع فقط (مثال)", type: "text", required: false, placeholder: EXAMPLE_ANNOUNCEMENT.activity },
          { id: "f-ad-period", key: "announcementPeriod", label: "فترة التقديم — للاطلاع فقط (مثال)", type: "text", required: false, placeholder: EXAMPLE_ANNOUNCEMENT.period, helperText: "في الوثيقة تُعرض فترة التقديم بالتقويمين الميلادي والهجري من بيانات الإعلان." },
          { id: "f-ad-plans", key: "announcementPlans", label: "مخططات الإعلان — للاطلاع فقط دون اختيار مخطط (مثال)", type: "textarea", required: false, placeholder: EXAMPLE_PLANS.join("\n") },
        ],
      },
    ],
  },
  {
    id: "step-coordinates",
    title: "الإحداثيات",
    isActive: true,
    sections: [
      {
        id: "sec-location",
        title: "الموقع الجغرافي",
        // الوثيقة (Main004): تُحدَّد الإحداثيات تلقائيًا من موقع الجهاز دون
        // تعديل، ويُمنع الإرسال خارج حدود منطقة الإعلان. حقل map مدعوم فعليًا
        // (زر «موقعي» + تحقق خادمي من lat/lng) فاستُخدم بدل حقلي خط عرض/طول،
        // لكنه يسمح بالنقر والإدخال اليدوي ولا يتحقق من حدود المنطقة (فجوة).
        description:
          "فعّل خدمة الموقع لتحديد موقعك الجغرافي من جهازك. يجب أن يكون موقع الجهاز داخل حدود منطقة الإعلان لإرسال الطلب.",
        audience: "APPLICANT",
        fields: [
          {
            id: "f-device-location",
            key: "deviceLocation",
            label: "الموقع الجغرافي (إحداثيات جهاز المستفيد)",
            type: "map",
            required: true,
            helperText: "حدّد موقعك من جهازك بزر «موقعي» لإثبات التواجد الحالي داخل المنطقة.",
          },
        ],
      },
    ],
  },
];

// Main011 — بيانات الأرض الممنوحة (موظف الفرع، داخلي، قبل الاعتماد المبدئي)
const stageFormScreening = [
  // خيارات المخطط من مخططات إعلان المثال لعدم وجود كيان إعلان/مخططات
  { id: "sf-plan", key: "grantedPlan", label: "المخطط", type: "select", required: true, options: EXAMPLE_PLANS, visibleToBeneficiary: false, placeholder: "اختر المخطط" },
  { id: "sf-plot", key: "plotNumber", label: "رقم القطعة", type: "text", required: true, visibleToBeneficiary: false, placeholder: "أدخل رقم القطعة" },
  { id: "sf-area", key: "area", label: "المساحة", type: "number", required: true, visibleToBeneficiary: false, placeholder: "أدخل المساحة رقماً" },
  // الوثيقة: قائمة متعددة الاختيار من المحاصيل المطرية بقيمة افتراضية
  // «قمح - شعير»؛ المنصة: اختيار واحد بلا افتراضي، وقائمة المحاصيل غير
  // معدودة في الوثيقة فلم تُخترع أصناف إضافية
  { id: "sf-crop", key: "cropType", label: "نوع المحاصيل", type: "select", required: true, options: ["قمح - شعير", "أخرى"], visibleToBeneficiary: false, placeholder: "اختر نوع المحاصيل (القيمة الافتراضية في الوثيقة: قمح - شعير)" },
  // إلزامي في الوثيقة عند اختيار «أخرى» فقط؛ لا إلزام شرطي في حقول المرحلة
  { id: "sf-other-crop", key: "otherCrop", label: "المحصول الآخر (إلزامي عند اختيار «أخرى»)", type: "text", required: false, visibleToBeneficiary: false, placeholder: "أدخل القيمة عند اختيار «أخرى»" },
];

// Main013 — تقرير الزيارة الميدانية (المراقب الميداني، داخلي)
const stageFormMonitoring = [
  { id: "sf-plowing", key: "plowingStatus", label: "حالة الحرث", type: "select", required: true, options: ["تم الحرث", "لم يتم الحرث", "أخرى"], visibleToBeneficiary: false, placeholder: "اختر حالة الحرث" },
  // إلزامي في الوثيقة عند اختيار «أخرى» فقط؛ لا إلزام شرطي في حقول المرحلة
  { id: "sf-plowing-note", key: "plowingClarification", label: "توضيح حالة الحرث (إلزامي عند اختيار «أخرى»)", type: "text", required: false, visibleToBeneficiary: false, placeholder: "أدخل القيمة عند اختيار «أخرى»" },
  // الوثيقة تجعل الملفين اختياريين عند «أخرى» في حالة الحرث؛ المنصة لا تدعم
  // ذلك فهما إلزاميان دائمًا هنا
  { id: "sf-visit-report", key: "visitReportFile", label: "تقرير الزيارة الميدانية", type: "file", required: true, visibleToBeneficiary: false, attachmentAccess: "EMPLOYEE" },
  { id: "sf-pledge", key: "pledgeFile", label: "التعهد والإقرار", type: "file", required: true, visibleToBeneficiary: false, attachmentAccess: "EMPLOYEE" },
];

// قالب الموافقة الزراعية (Main017): الديباجة والبنود ثانيًا–رابعًا والموسم
// ورقم/تاريخ الخطاب تأتي في الوثيقة من بيانات الإعلان، ولا كيان إعلان في
// المنصة فلم تُخترع نصوصها. متغيرات حقول الأرض غير معروفة للمنصة حاليًا
// (LETTER_VARIABLES) فتبقى حرفيًا عند الطباعة؛ المعروف منها coopName
// (اسم مقدم الطلب) وrequestNumber وserviceName.
const letterTemplate = {
  title: "موافقة زراعة",
  headerOrg: "وزارة البيئة والمياه والزراعة — منصة نما",
  body:
    "تُمنح هذه الموافقة الزراعية للمستفيد {{coopName}} برقم هوية {{applicantNationalId}}، بناءً على الطلب رقم {{requestNumber}} على خدمة {{serviceName}}، لزراعة نوع المحاصيل {{cropType}} في المخطط {{grantedPlan}}، قطعة رقم {{plotNumber}}، بمساحة {{area}}، وذلك للزراعة البعلية الموسمية لمدة أربعة أشهر وفقًا للضوابط والاشتراطات المعتمدة. وتُعد هذه الموافقة الزراعية النهائية عقد الأرض.",
  signerTitle: "مدير الفرع",
  showSeal: true,
  showQr: true,
  showCertText: true,
  certText:
    "هذه الموافقة الزراعية مختومة وموقعة إلكترونيًا من أنظمة وزارة البيئة والمياه والزراعة، ويمكن التحقق من صحتها بمسح رمز التحقق.",
  numberPrefix: "RAINFED-",
  sequenceDigits: 6,
};

function notifyEmployee(stageLabel: string) {
  return {
    id: `n-emp-${stageLabel}`,
    enabled: true,
    recipientType: "STAGE_GROUP",
    channels: ["EMAIL", "SMS"],
    titleTemplate: "ورد طلب جديد — {{stage.name}}",
    bodyTemplate: "ورد الطلب رقم {{request.requestNumber}} — {{stage.name}}.",
  };
}
function notifyBeneficiary(id: string, title: string, body: string) {
  return {
    id,
    enabled: true,
    recipientType: "BENEFICIARY",
    channels: ["IN_APP", "SMS"],
    titleTemplate: title,
    bodyTemplate: body,
  };
}

// نصوص إشعارات الوثيقة حرفيًا (مع {{request.requestNumber}} مكان {رقم الطلب})
const NOTIFY_RECEIVED = "تم استلام طلبك رقم {{request.requestNumber}} بنجاح.";
// {اسم / رقم المخطط} لا متغير قالب له في المنصة، فبقي بصيغة مفردة الأقواس
// حتى لا يحذفه محرك القوالب (المتغير المجهول بصيغة {{ }} يُستبدل بفراغ)
const NOTIFY_PRELIMINARY =
  "نفيدكم بقبول طلبكم رقم {{request.requestNumber}} مبدئياً على المخطط ({اسم / رقم المخطط}) للبدء في الزراعة. يُرجى تمكين المراقب الميداني من زيارة الموقع عند طلب ذلك.";
const NOTIFY_REREFERRED =
  "نفيدكم بأن طلبكم رقم {{request.requestNumber}} أُحيل مجدداً إلى المراقبة الميدانية، يُرجى تمكين المراقب من زيارة الموقع.";
const NOTIFY_ACCEPTED =
  "نفيدكم بقبول طلبكم رقم {{request.requestNumber}} على خدمة التقديم على الأراضي الزراعية البعلية. الموافقة الزراعية النهائية مختومة وموقعة إلكترونياً، ويمكنكم طباعتها من تفاصيل الطلب في منصة نما.";
// السبب يصل عبر finalDecisionMessage الذي يُكتب من ملاحظات إجراء الرفض الإلزامية
const NOTIFY_REJECTED =
  "نعتذر عن قبول طلبكم رقم {{request.requestNumber}} على خدمة التقديم على الأراضي الزراعية البعلية. السبب: {{request.finalDecisionMessage}}. نشكر اهتمامكم.";

async function main() {
  // مجموعات الأدوار الأربعة + أعضاء مثال
  // مسؤول الإعلانات لا مرحلة له في المسار: شاشات الإعلانات غير موجودة ككيان
  const groupsDef = [
    { code: "RAINFED_ADS_OFFICER", nameAr: "مسؤول الإعلانات", scope: "ALL_BRANCHES", username: "rainfed.ads.example", displayName: "مسؤول إعلانات (مثال)" },
    { code: "RAINFED_BRANCH_OFFICER", nameAr: "موظف الفرع (فرز الطلب)", scope: "BRANCH", username: "rainfed.officer.example", displayName: "موظف فرع (مثال)" },
    { code: "RAINFED_FIELD_MONITOR", nameAr: "المراقب الميداني", scope: "BRANCH", username: "rainfed.monitor.example", displayName: "مراقب ميداني (مثال)" },
    { code: "RAINFED_BRANCH_MANAGER", nameAr: "مدير الفرع", scope: "BRANCH", username: "rainfed.manager.example", displayName: "مدير فرع (مثال)" },
  ];
  const groups: Record<string, { id: string }> = {};
  for (const g of groupsDef) {
    const group = await prisma.employeeGroup.upsert({
      where: { code: g.code },
      update: { nameAr: g.nameAr, scope: g.scope, isActive: true },
      create: { code: g.code, nameAr: g.nameAr, scope: g.scope },
    });
    groups[g.code] = group;
    await prisma.groupMember.upsert({
      where: { groupId_username: { groupId: group.id, username: g.username } },
      update: { displayName: g.displayName, isActive: true },
      create: { groupId: group.id, username: g.username, displayName: g.displayName },
    });
  }

  // مسار المعالجة
  const workflow = await prisma.workflow.upsert({
    where: { code: WORKFLOW_CODE },
    update: { nameAr: "مسار التقديم على الأراضي الزراعية البعلية", isActive: true },
    create: {
      code: WORKFLOW_CODE,
      nameAr: "مسار التقديم على الأراضي الزراعية البعلية",
      description: "فرز الطلب من موظف الفرع، ثم المراقبة الميدانية، ثم اعتماد تقرير المراقب والموافقة النهائية من مدير الفرع.",
    },
  });

  // الإشعارات مرتبطة بدخول المرحلة لا بالإجراء، فأقرب مواضع ممكنة:
  // - الاستلام على دخول الفرز: يصل عند التقديم، ويتكرر خطأً عند إعادة
  //   المراقب الطلب إلى الفرز (إعادة داخلية لا يُشعَر بها المستفيد في الوثيقة).
  // - الموافقة المبدئية والإحالة مجددًا على دخول المراقبة: الاعتماد المبدئي
  //   انتقال لنفس مرحلة الفرز فلا مرحلة دخول له، فتصل الموافقة المبدئية عند
  //   الإحالة للمراقبة (بعد «اعتماد الطلب»)، وتصل الرسالتان معًا عند كل دخول
  //   للمراقبة: أول إحالة، وإعادة الإحالة بعد الإعادة للفرز، وإعادة مدير
  //   الفرع الطلب للمراقبة (وهي إعادة داخلية لا إشعار لها في الوثيقة).
  // - القبول النهائي على دخول «مكتمل»، والرفض بالسبب على دخول «مرفوض»: دقيقان.
  const stagesDef = [
    // بداية المسار عند المستفيد: إدخال الطلب (تقديم / حفظ مسودة / إلغاء)
    { code: "RAINFED_ENTRY", order: 1, nameAr: "إدخال الطلب", actorType: "APPLICANT", isStart: true, isEnd: false, beneficiaryStatus: "DRAFT", allowApplicantCancel: true, stageFormSchema: "[]", notifications: "[]", group: null },
    {
      code: "RAINFED_SCREENING", order: 2, nameAr: "فرز الطلب", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW",
      stageFormSchema: J(stageFormScreening),
      // STAGE داخلي، ونموذج Main011 مرتبط بإجراء الاعتماد المبدئي وحده حتى لا
      // يُطالب به عند «اعتماد الطلب» أو الرفض
      stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "STAGE", actionCode: "PRELIMINARY_APPROVAL" }),
      notifications: J([notifyBeneficiary("n-received", "تم استلام طلبك", NOTIFY_RECEIVED), notifyEmployee("screening")]),
      group: "RAINFED_BRANCH_OFFICER",
    },
    {
      code: "RAINFED_FIELD_MONITORING", order: 3, nameAr: "المراقبة الميدانية", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW",
      stageFormSchema: J(stageFormMonitoring),
      stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "STAGE", actionCode: "SUBMIT_VISIT_REPORT" }),
      notifications: J([
        notifyBeneficiary("n-preliminary", "موافقة مبدئية على طلبك", NOTIFY_PRELIMINARY),
        notifyBeneficiary("n-referred-again", "إحالة طلبك مجدداً إلى المراقبة الميدانية", NOTIFY_REREFERRED),
        notifyEmployee("monitoring"),
      ]),
      group: "RAINFED_FIELD_MONITOR",
    },
    {
      // Main015 عرض تقرير المراقب للقراءة فقط: تعرضه المنصة من بيانات المراحل
      // المتراكمة، فلا نموذج مرحلة لمدير الفرع
      code: "RAINFED_FINAL_APPROVAL", order: 4, nameAr: "اعتماد تقرير المراقب والموافقة النهائية", actorType: "EMPLOYEE_GROUP", isStart: false, isEnd: false, beneficiaryStatus: "UNDER_REVIEW",
      stageFormSchema: "[]",
      stageFormSettings: J({ filler: "EMPLOYEE", audience: "INTERNAL", fillTiming: "AT_STAGE", formType: "PROCEDURE" }),
      notifications: J([notifyEmployee("final-approval")]),
      group: "RAINFED_BRANCH_MANAGER",
    },
    { code: "ApprovedCompleted", order: 5, nameAr: "مكتمل — صدرت الموافقة الزراعية", actorType: "SYSTEM", isStart: false, isEnd: true, beneficiaryStatus: "COMPLETED", stageFormSchema: "[]", notifications: J([notifyBeneficiary("n-accepted", "قبول طلبك على الأراضي الزراعية البعلية", NOTIFY_ACCEPTED)]), group: null },
    { code: "RejectedFinal", order: 6, nameAr: "مرفوض", actorType: "SYSTEM", isStart: false, isEnd: true, beneficiaryStatus: "COMPLETED", stageFormSchema: "[]", notifications: J([notifyBeneficiary("n-rejected", "اعتذار عن قبول طلبك", NOTIFY_REJECTED)]), group: null },
    { code: "CancelledFinal", order: 7, nameAr: "ملغى من المستفيد", actorType: "APPLICANT", isStart: false, isEnd: true, beneficiaryStatus: "CANCELLED", stageFormSchema: "[]", notifications: "[]", group: null },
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
  // ملاحظات الإجراء إلزامية عند الرفض والإعادة للمرحلة السابقة فقط كما في الوثيقة
  await prisma.stageTransition.deleteMany({
    where: { fromStage: { workflowId: workflow.id } },
  });
  const transitions = [
    // إجراءات المستفيد في مرحلة إدخال الطلب
    { from: "RAINFED_ENTRY", order: 1, actionCode: "SUBMIT", actionNameAr: "تقديم الطلب", actionColor: "green", toStageCode: "RAINFED_SCREENING", toStageNameAr: "فرز الطلب", requiresComment: false, group: null },
    { from: "RAINFED_ENTRY", order: 2, actionCode: "SAVE_DRAFT", actionNameAr: "حفظ مسودة", actionColor: "slate", toStageCode: "RAINFED_ENTRY", toStageNameAr: "إدخال الطلب", requiresComment: false, group: null },
    { from: "RAINFED_ENTRY", order: 3, actionCode: "CANCEL_BY_BENEFICIARY", actionNameAr: "إلغاء الطلب", actionColor: "red", toStageCode: "CancelledFinal", toStageNameAr: "ملغى من المستفيد", requiresComment: false, group: null },
    // الفرز إجراءان متتابعان في نفس المرحلة: اعتماد مبدئي يبقى في الفرز
    // (انتقال لنفس المرحلة) ثم اعتماد الطلب يحيل للمراقبة؛ المنصة لا تخفي
    // أيًا منهما حسب حالة الطلب فترتيبهما غير مُلزَم آليًا
    { from: "RAINFED_SCREENING", order: 1, actionCode: "PRELIMINARY_APPROVAL", actionNameAr: "اعتماد مبدئي", actionColor: "indigo", toStageCode: "RAINFED_SCREENING", toStageNameAr: "فرز الطلب", requiresComment: false, group: "RAINFED_BRANCH_OFFICER" },
    { from: "RAINFED_SCREENING", order: 2, actionCode: "APPROVE_REQUEST", actionNameAr: "اعتماد الطلب", actionColor: "green", toStageCode: "RAINFED_FIELD_MONITORING", toStageNameAr: "المراقبة الميدانية", requiresComment: false, group: "RAINFED_BRANCH_OFFICER" },
    { from: "RAINFED_SCREENING", order: 3, actionCode: "REJECT", actionNameAr: "رفض الطلب", actionColor: "red", toStageCode: "RejectedFinal", toStageNameAr: "مرفوض", requiresComment: true, group: "RAINFED_BRANCH_OFFICER" },
    // المراقبة: رفع التقرير أو الإعادة للفرز فقط، لا رفض للمراقب
    { from: "RAINFED_FIELD_MONITORING", order: 1, actionCode: "SUBMIT_VISIT_REPORT", actionNameAr: "رفع تقرير الزيارة", actionColor: "green", toStageCode: "RAINFED_FINAL_APPROVAL", toStageNameAr: "اعتماد تقرير المراقب والموافقة النهائية", requiresComment: false, group: "RAINFED_FIELD_MONITOR" },
    { from: "RAINFED_FIELD_MONITORING", order: 2, actionCode: "RETURN_TO_SCREENING", actionNameAr: "إعادة إلى مرحلة فرز الطلب", actionColor: "amber", toStageCode: "RAINFED_SCREENING", toStageNameAr: "فرز الطلب", requiresComment: true, group: "RAINFED_FIELD_MONITOR" },
    // مدير الفرع: اعتماد نهائي أو إعادة للمراقبة أو رفض
    { from: "RAINFED_FINAL_APPROVAL", order: 1, actionCode: "FINAL_APPROVAL", actionNameAr: "الاعتماد النهائي", actionColor: "green", toStageCode: "ApprovedCompleted", toStageNameAr: "مكتمل — صدرت الموافقة الزراعية", requiresComment: false, group: "RAINFED_BRANCH_MANAGER" },
    { from: "RAINFED_FINAL_APPROVAL", order: 2, actionCode: "RETURN_TO_MONITORING", actionNameAr: "إعادة إلى مرحلة المراقبة الميدانية", actionColor: "amber", toStageCode: "RAINFED_FIELD_MONITORING", toStageNameAr: "المراقبة الميدانية", requiresComment: true, group: "RAINFED_BRANCH_MANAGER" },
    { from: "RAINFED_FINAL_APPROVAL", order: 3, actionCode: "REJECT", actionNameAr: "رفض الطلب", actionColor: "red", toStageCode: "RejectedFinal", toStageNameAr: "مرفوض", requiresComment: true, group: "RAINFED_BRANCH_MANAGER" },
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
        requiresComment: t.requiresComment,
        allowedGroupIds: J(t.group ? [groups[t.group].id] : []),
        isActive: true,
      },
    });
  }

  // الخدمة — شروط اتفاقية الاستخدام في الوثيقة، مع تعديل الشرط الأول بقرار Ahmed
  // الشفهي 2026-12-22 (السماح بالقبائل النازحة) وبقاء العمر 21 كما في الوثيقة
  const terms = [
    "أن يكون المتقدم سعودي الجنسية أو من القبائل النازحة.",
    "ألا يقل العمر عن 21 سنة.",
    "أن يكون من سكان المنطقة المعلن عنها حسب العنوان الوطني المسجل.",
    "إثبات التواجد الحالي داخل المنطقة من خلال الموقع الجغرافي للجهاز.",
    "طباعة الموافقة الزراعية من المنصة بعد الاعتماد النهائي.",
    "تمكين المراقب الميداني من زيارة الموقع عند طلب ذلك.",
    "لا تصدر الموافقة الزراعية النهائية إلا بعد اعتماد تقرير المراقب والموافقة النهائية من مدير الفرع.",
  ];
  const serviceData = {
    name: "التقديم على الأراضي الزراعية البعلية",
    nameEn: "Applying for Rainfed Agricultural Lands",
    description:
      "خدمة «التقديم على الأراضي الزراعية البعلية» خدمة إلكترونية تقدَّم عبر منصة نما، تتيح للمستفيد من الأفراد التقديم على الأراضي المخصصة للزراعة البعلية الموسمية خلال فترة التقديم المحددة في الإعلان، وتكون مدة العمل في الأرض أربعة أشهر فقط، وفقًا للضوابط والاشتراطات المعتمدة.",
    overview:
      "يُنشئ مسؤول الإعلانات إعلانًا عن مخططات الأراضي البعلية بفترة تقديم محددة، ويقدّم المستفيد طلبه دون تحديد مخطط، ثم يمرّ الطلب بمراحل المعالجة الآتية: فرز الطلب من موظف الفرع، ثم المراقبة الميدانية من المراقب الميداني، ثم اعتماد تقرير المراقب والموافقة النهائية من مدير الفرع. وعند الاعتماد النهائي تصدر الموافقة الزراعية النهائية مختومة وموقعة إلكترونيًا برمز تحقق، ويتاح للمستفيد طباعتها. وتكون مدة العمل في الأرض أربعة أشهر فقط.",
    processingMechanism: "فرز الطلب من موظف الفرع، ثم المراقبة الميدانية من المراقب الميداني، ثم اعتماد تقرير المراقب والموافقة النهائية من مدير الفرع وإصدار الموافقة الزراعية النهائية.",
    beneficiaryTypes: J(["INDIVIDUAL"]),
    beneficiarySubTypes: "الأفراد (سعودي أو من القبائل النازحة)",
    tags: J(["أراضٍ زراعية بعلية", "زراعة موسمية", "موافقة زراعية"]),
    tagsEn: J(["rainfed agricultural lands", "seasonal farming", "agricultural approval"]),
    // الرسوم والمدة وتاريخ الإطلاق غير مذكورة في الوثيقة (مسودة إصدار 0)
    slaDuration: "غير محددة في الوثيقة",
    responseTime: "غير محددة في الوثيقة",
    fees: "غير مذكورة في الوثيقة",
    launchDate: "غير مذكور في الوثيقة",
    serviceLanguage: "العربية",
    sectorName: "الزراعة",
    classification: "الزراعة البعلية",
    isSeasonal: true,
    // لا مستندات مطلوبة من المستفيد في الوثيقة
    requiredDocs: J(["لا مستندات مطلوبة من المستفيد في الوثيقة"]),
    attachments: J([]),
    terms: J(
      terms.map((descriptionAr, i) => ({
        descriptionAr,
        descriptionEn: "",
        sortOrder: i + 1,
        link: "",
        isActive: true,
      }))
    ),
    serviceSteps: J([
      { descriptionAr: "تقديم الطلب عبر نموذج من خمس خطوات خلال فترة التقديم المحددة في الإعلان، دون تحديد مخطط", descriptionEn: "Submit via a five-step form during the announcement period, without choosing a plan", sortOrder: 1, isActive: true },
      { descriptionAr: "فرز الطلب من موظف الفرع والاعتماد المبدئي وإدخال بيانات الأرض الممنوحة", descriptionEn: "Screening and preliminary approval by the branch officer", sortOrder: 2, isActive: true },
      { descriptionAr: "المراقبة الميدانية ورفع تقرير الزيارة وحالة الحرث والتعهد والإقرار", descriptionEn: "Field monitoring visit and report", sortOrder: 3, isActive: true },
      { descriptionAr: "اعتماد تقرير المراقب والموافقة النهائية من مدير الفرع وإصدار الموافقة الزراعية النهائية وطباعتها", descriptionEn: "Final approval by the branch manager and printing the agricultural approval", sortOrder: 4, isActive: true },
    ]),
    formSchema: J(formSchema),
    workflowSteps: J([]),
    workflowId: workflow.id,
    issueCertificate: true,
    letterTemplate: J(letterTemplate),
    // الأهلية: سعودي أو قبائل نازحة (OR) بقرار Ahmed الشفهي، وعمر 21 كما في
    // الوثيقة قاعدة منفصلة للجميع، ومنع طلب قيد المعالجة. فئة القبائل
    // النازحة تعيدها بيانات الهوية فيُقبل صاحبها مباشرة كغيره.
    // شرط سكان المنطقة حسب العنوان الوطني والموقع داخل حدودها لا قاعدة لهما.
    eligibilityRules: J({
      generalRules: [
        { ruleCode: "NATIONALITY", enabled: true, nationalityMode: "SPECIFIC", allowedNationalities: ["SA", "DISPLACED_TRIBES"] },
        { ruleCode: "MIN_AGE", enabled: true, minAge: 21 },
        { ruleCode: "CONCURRENT_IN_PROGRESS_POLICY", enabled: true, allowConcurrentInProgress: false },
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

  // طلبات مثال ثابتة الأرقام حتى لا تتكرر عند إعادة التشغيل
  const year = new Date().getFullYear();
  const baseFormData = {
    agreementAccepted: true,
    announcementNumber: EXAMPLE_ANNOUNCEMENT.number,
    announcementRegion: EXAMPLE_ANNOUNCEMENT.region,
    announcementActivity: EXAMPLE_ANNOUNCEMENT.activity,
    announcementPeriod: EXAMPLE_ANNOUNCEMENT.period,
    announcementPlans: EXAMPLE_PLANS.join("\n"),
    deviceLocation: { lat: 24.7136, lng: 46.6753, label: "موقع الجهاز (مثال)" },
  };

  function screeningSubmission(plan: string, plot: string, area: number) {
    return {
      stageCode: "RAINFED_SCREENING",
      stageName: "فرز الطلب",
      actorName: "موظف فرع (مثال)",
      submittedAt: new Date().toISOString(),
      fields: [
        { key: "grantedPlan", label: "المخطط", type: "select", value: plan, visibleToBeneficiary: false },
        { key: "plotNumber", label: "رقم القطعة", type: "text", value: plot, visibleToBeneficiary: false },
        { key: "area", label: "المساحة", type: "number", value: area, visibleToBeneficiary: false },
        { key: "cropType", label: "نوع المحاصيل", type: "select", value: "قمح - شعير", visibleToBeneficiary: false },
      ],
    };
  }
  function monitoringSubmission(plowing: string) {
    return {
      stageCode: "RAINFED_FIELD_MONITORING",
      stageName: "المراقبة الميدانية",
      actorName: "مراقب ميداني (مثال)",
      submittedAt: new Date().toISOString(),
      fields: [
        { key: "plowingStatus", label: "حالة الحرث", type: "select", value: plowing, visibleToBeneficiary: false },
        { key: "visitReportFile", label: "تقرير الزيارة الميدانية", type: "file", value: "تقرير-الزيارة-الميدانية-مثال.pdf", visibleToBeneficiary: false },
        { key: "pledgeFile", label: "التعهد والإقرار", type: "file", value: "التعهد-والإقرار-مثال.pdf", visibleToBeneficiary: false },
      ],
    };
  }

  async function upsertExampleRequest(opts: {
    requestNumber: string;
    applicantName: string;
    applicantNationalId: string;
    applicantEmail: string;
    applicantPhone: string;
    status: string;
    beneficiaryStatus: string;
    currentStageCode: string;
    currentStageName: string;
    stageFormData: Record<string, unknown>;
    finalOutcomeLabel?: string | null;
    finalDecisionMessage?: string | null;
    certificateNumber?: string | null;
    letterData?: Record<string, string> | null;
    logs: Array<{ stepName: string; stepType: string; actorName: string; actorRole: string; action: string; comment: string }>;
  }) {
    const issuedAt = opts.certificateNumber ? new Date() : null;
    // مدة العمل في الأرض أربعة أشهر في الوثيقة
    const expiresAt = issuedAt ? new Date(issuedAt) : null;
    if (expiresAt) expiresAt.setMonth(expiresAt.getMonth() + 4);
    const data = {
      serviceId: service.id,
      serviceName: service.name,
      serviceVersion: service.version,
      applicantName: opts.applicantName,
      applicantNationalId: opts.applicantNationalId,
      applicantType: "INDIVIDUAL",
      applicantEmail: opts.applicantEmail,
      applicantPhone: opts.applicantPhone,
      applicantOrgName: null,
      applicantCrNumber: null,
      applicantAddress: "العنوان الوطني — منطقة الرياض (مثال)",
      formData: J(baseFormData),
      formSchemaSnapshot: J(formSchema),
      workflowSnapshot: J([]),
      stageFormData: J(opts.stageFormData),
      currentStageCode: opts.currentStageCode,
      currentStageName: opts.currentStageName,
      status: opts.status,
      beneficiaryStatus: opts.beneficiaryStatus,
      returnReason: null,
      finalOutcomeLabel: opts.finalOutcomeLabel ?? null,
      finalDecisionMessage: opts.finalDecisionMessage ?? null,
      certificateNumber: opts.certificateNumber ?? null,
      certificateIssuedAt: issuedAt,
      certificateExpiresAt: expiresAt,
      letterTemplateSnapshot: opts.letterData
        ? J({ template: letterTemplate, data: opts.letterData })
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

  const completedApprovalNumber = `RAINFED-${year}000101`;
  const completed = await upsertExampleRequest({
    requestNumber: "RAINFED-EXAMPLE-001",
    applicantName: "مستفيد أول (مثال)",
    applicantNationalId: "1000000011",
    applicantEmail: "rainfed.example1@example.sa",
    applicantPhone: "0500000011",
    status: "COMPLETED",
    beneficiaryStatus: "COMPLETED",
    currentStageCode: "ApprovedCompleted",
    currentStageName: "مكتمل — صدرت الموافقة الزراعية",
    stageFormData: {
      RAINFED_SCREENING: screeningSubmission(EXAMPLE_PLANS[0], "101", 5000),
      RAINFED_FIELD_MONITORING: monitoringSubmission("تم الحرث"),
    },
    finalOutcomeLabel: "مقبول",
    finalDecisionMessage: "اعتمد تقرير المراقب وصدرت الموافقة الزراعية النهائية (مثال).",
    certificateNumber: completedApprovalNumber,
    letterData: {
      coopName: "مستفيد أول (مثال)",
      applicantNationalId: "1000000011",
      grantedPlan: EXAMPLE_PLANS[0],
      plotNumber: "101",
      area: "5000",
      cropType: "قمح - شعير",
      requestNumber: "RAINFED-EXAMPLE-001",
      serviceName: service.name,
    },
    logs: [
      { stepName: "إدخال الطلب", stepType: "SUBMIT", actorName: "مستفيد أول (مثال)", actorRole: "المستفيد", action: "SUBMITTED", comment: "تم تقديم طلب المثال والموافقة على اتفاقية الاستخدام." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "PRELIMINARY_APPROVAL", comment: "اعتماد مبدئي بعد إدخال بيانات الأرض الممنوحة (مثال)." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "APPROVE_REQUEST", comment: "اعتماد الطلب وإحالته إلى المراقبة الميدانية (مثال)." },
      { stepName: "المراقبة الميدانية", stepType: "HUMAN", actorName: "مراقب ميداني (مثال)", actorRole: "المراقب الميداني", action: "SUBMIT_VISIT_REPORT", comment: "رفع تقرير الزيارة: تم الحرث، وأرفق التعهد والإقرار (مثال)." },
      { stepName: "اعتماد تقرير المراقب والموافقة النهائية", stepType: "HUMAN", actorName: "مدير فرع (مثال)", actorRole: "مدير الفرع", action: "FINAL_APPROVAL", comment: `الاعتماد النهائي وصدرت الموافقة الزراعية رقم ${completedApprovalNumber} (مثال).` },
    ],
  });

  const inMonitoring = await upsertExampleRequest({
    requestNumber: "RAINFED-EXAMPLE-002",
    applicantName: "مستفيد ثانٍ (مثال)",
    applicantNationalId: "1000000012",
    applicantEmail: "rainfed.example2@example.sa",
    applicantPhone: "0500000012",
    status: "IN_PROGRESS",
    beneficiaryStatus: "UNDER_REVIEW",
    currentStageCode: "RAINFED_FIELD_MONITORING",
    currentStageName: "المراقبة الميدانية",
    stageFormData: {
      RAINFED_SCREENING: screeningSubmission(EXAMPLE_PLANS[1], "202", 7500),
    },
    logs: [
      { stepName: "إدخال الطلب", stepType: "SUBMIT", actorName: "مستفيد ثانٍ (مثال)", actorRole: "المستفيد", action: "SUBMITTED", comment: "تم تقديم طلب المثال الثاني والموافقة على اتفاقية الاستخدام." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "PRELIMINARY_APPROVAL", comment: "اعتماد مبدئي بعد إدخال بيانات الأرض الممنوحة (مثال)." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "APPROVE_REQUEST", comment: "اعتماد الطلب وإحالته إلى المراقبة الميدانية (مثال)." },
    ],
  });

  const rejectedReason = "عدم حرث الأرض وفق تقرير الزيارة الميدانية (مثال).";
  const rejected = await upsertExampleRequest({
    requestNumber: "RAINFED-EXAMPLE-003",
    applicantName: "مستفيد ثالث (مثال)",
    applicantNationalId: "1000000013",
    applicantEmail: "rainfed.example3@example.sa",
    applicantPhone: "0500000013",
    status: "REJECTED",
    beneficiaryStatus: "COMPLETED",
    currentStageCode: "RejectedFinal",
    currentStageName: "مرفوض",
    stageFormData: {
      RAINFED_SCREENING: screeningSubmission(EXAMPLE_PLANS[0], "303", 3000),
      RAINFED_FIELD_MONITORING: monitoringSubmission("لم يتم الحرث"),
    },
    finalOutcomeLabel: "مرفوض",
    finalDecisionMessage: rejectedReason,
    logs: [
      { stepName: "إدخال الطلب", stepType: "SUBMIT", actorName: "مستفيد ثالث (مثال)", actorRole: "المستفيد", action: "SUBMITTED", comment: "تم تقديم طلب المثال الثالث والموافقة على اتفاقية الاستخدام." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "PRELIMINARY_APPROVAL", comment: "اعتماد مبدئي بعد إدخال بيانات الأرض الممنوحة (مثال)." },
      { stepName: "فرز الطلب", stepType: "HUMAN", actorName: "موظف فرع (مثال)", actorRole: "موظف الفرع (فرز الطلب)", action: "APPROVE_REQUEST", comment: "اعتماد الطلب وإحالته إلى المراقبة الميدانية (مثال)." },
      { stepName: "المراقبة الميدانية", stepType: "HUMAN", actorName: "مراقب ميداني (مثال)", actorRole: "المراقب الميداني", action: "SUBMIT_VISIT_REPORT", comment: "رفع تقرير الزيارة: لم يتم الحرث (مثال)." },
      { stepName: "اعتماد تقرير المراقب والموافقة النهائية", stepType: "HUMAN", actorName: "مدير فرع (مثال)", actorRole: "مدير الفرع", action: "REJECT", comment: rejectedReason },
    ],
  });

  console.log("تم زرع مثال خدمة التقديم على الأراضي الزراعية البعلية بنجاح.");
  console.log(`الخدمة: ${service.name} (${service.code}) — المعرف: ${service.id}`);
  console.log(`طلب مكتمل: ${completed.requestNumber} — رقم الموافقة الزراعية: ${completed.certificateNumber}`);
  console.log(`طلب في المراقبة الميدانية: ${inMonitoring.requestNumber}`);
  console.log(`طلب مرفوض: ${rejected.requestNumber} — السبب: ${rejectedReason}`);
  console.log("روابط للعرض بعد تشغيل الخادم:");
  console.log(`- بطاقة الخدمة: http://localhost:3000/services/${service.id}`);
  console.log(`- التقديم: http://localhost:3000/services/${service.id}/apply`);
  console.log(`- إعداد الخدمة: http://localhost:3000/admin/services/${service.id}`);
  console.log(`- الطلب المكتمل: http://localhost:3000/requests/${completed.id}`);
  console.log(`- الموافقة الزراعية: http://localhost:3000/requests/${completed.id}/certificate`);
  console.log(`- التحقق: http://localhost:3000/verify/${completed.certificateNumber}`);
  console.log(`- الطلب في المراقبة: http://localhost:3000/requests/${inMonitoring.id}`);
  console.log(`- الطلب المرفوض: http://localhost:3000/requests/${rejected.id}`);
}

main()
  .catch((e) => {
    console.error("فشل زرع المثال:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
