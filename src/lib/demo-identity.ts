// هوية تجريبية للبيئة التجريبية (قرار أحمد 2026-12-22): المحاكاة في الربط
// الخارجي فقط (نفاذ الحقيقي)، أما الصلاحيات فينفذها الخادم فعليًا بحسب الدور.
// الإنتاج الحقيقي يحتاج عقد تكامل نفاذ/Active Directory — موثق في SYSTEM.md.
export type DemoRole = "BENEFICIARY" | "EMPLOYEE" | "ADMIN" | "QUALITY";

export interface DemoUser {
  id: string;
  name: string;
  role: DemoRole;
  roleLabel: string;
  nationalId?: string;
  accountType?: string;
  email?: string;
  phone?: string;
  groupCodes: string[]; // مجموعات الموظف الوظيفية
}

export const DEMO_USERS: DemoUser[] = [
  {
    id: "beneficiary-individual",
    name: "عبدالله عبدالرحمن عبدالله الدخيل",
    role: "BENEFICIARY",
    roleLabel: "مستفيد (فرد)",
    nationalId: "1016391953",
    accountType: "INDIVIDUAL",
    email: "a.aldakhil@example.sa",
    phone: "0591933447",
    groupCodes: [],
  },
  {
    id: "beneficiary-business",
    name: "وداد سليم مرزوق الجهني",
    role: "BENEFICIARY",
    roleLabel: "مستفيد (منشأة)",
    nationalId: "1006884108",
    accountType: "BUSINESS",
    email: "w.aljuhani@tuhami-agri.sa",
    phone: "0591933447",
    groupCodes: [],
  },
  {
    id: "employee-initial",
    name: "سارة المراجعة الأولية",
    role: "EMPLOYEE",
    roleLabel: "موظفة مراجعة أولية",
    email: "s.review@mewa.gov.sa",
    groupCodes: ["INITIAL_REVIEW_TEAM"],
  },
  {
    id: "employee-technical",
    name: "خالد المعالجة الفنية",
    role: "EMPLOYEE",
    roleLabel: "موظف معالجة فنية",
    email: "k.tech@mewa.gov.sa",
    groupCodes: ["TECHNICAL_PROCESSING_TEAM"],
  },
  {
    id: "employee-coop",
    name: "منى دراسة التعاونيات",
    role: "EMPLOYEE",
    roleLabel: "موظفة إدارة التعاونيات",
    email: "m.coop@mewa.gov.sa",
    groupCodes: ["COOP_STUDY_OFFICERS", "COOP_GM", "AGRICULTURE_DEPUTY"],
  },
  {
    id: "quality-reviewer",
    name: "ريم مراجعة الجودة",
    role: "QUALITY",
    roleLabel: "مراجعة جودة",
    email: "r.quality@mewa.gov.sa",
    groupCodes: [],
  },
  {
    id: "system-admin",
    name: "مسؤول النظام التجريبي",
    role: "ADMIN",
    roleLabel: "مسؤول نظام",
    email: "admin@mewa.gov.sa",
    groupCodes: ["SYSTEM_ADMIN"],
  },
];

export const DEMO_COOKIE = "naama_demo_user";
export const DEFAULT_DEMO_USER = DEMO_USERS.find((u) => u.role === "ADMIN")!;

export function demoUserById(id: string | null | undefined): DemoUser | null {
  if (!id) return null;
  return DEMO_USERS.find((u) => u.id === id) || null;
}

export function demoUserByNationalId(nationalId: string | null | undefined): DemoUser | null {
  if (!nationalId) return null;
  return DEMO_USERS.find((u) => u.nationalId === String(nationalId)) || null;
}

/** الهوية من ترويسة x-demo-user (اختبار/API) أو كوكي تسجيل الدخول المحاكى. */
export function identityFromRequest(request: {
  headers: { get(name: string): string | null };
}): DemoUser {
  const header = request.headers.get("x-demo-user");
  const fromHeader = demoUserById(header);
  if (fromHeader) return fromHeader;
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${DEMO_COOKIE}=([^;]+)`));
  const fromCookie = demoUserById(match ? decodeURIComponent(match[1]) : null);
  return fromCookie || DEFAULT_DEMO_USER;
}

export function isBeneficiaryOwner(
  user: DemoUser,
  req: { applicantUserId?: string | null; applicantNationalId?: string | null }
): boolean {
  if (user.role !== "BENEFICIARY") return false;
  if (req.applicantUserId) return req.applicantUserId === user.id;
  return Boolean(user.nationalId && req.applicantNationalId === user.nationalId);
}
