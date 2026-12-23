// دورة حياة بيئات الخدمة (قرار أحمد 2026-12-22):
// تجريبية (تصميم وتجربة، كل شيء يعمل بمحاكاة خارجية) ← جودة (تحقق) ← إطلاق (إنتاج).
export type ServiceEnvironment = "TEST" | "QUALITY" | "PRODUCTION";

export const ENVIRONMENT_LABELS: Record<ServiceEnvironment, string> = {
  TEST: "البيئة التجريبية",
  QUALITY: "بيئة الجودة",
  PRODUCTION: "الإطلاق (إنتاج)",
};

export const ENVIRONMENT_BADGE: Record<ServiceEnvironment, string> = {
  TEST: "bg-amber-50 text-amber-800 border-amber-300",
  QUALITY: "bg-indigo-50 text-indigo-800 border-indigo-300",
  PRODUCTION: "bg-emerald-50 text-emerald-800 border-emerald-300",
};

/** البيئة الفعلية: المنشورة قبل هذا القرار تُعامل كمطلقة دون كسر. */
export function effectiveEnvironment(s: {
  status?: string | null;
  environment?: string | null;
}): ServiceEnvironment {
  if (s.status === "PUBLISHED") return "PRODUCTION";
  if (s.environment === "QUALITY") return "QUALITY";
  if (s.environment === "PRODUCTION") return "TEST"; // مسودة لا تكون إنتاجًا
  return "TEST";
}

export function environmentLabel(env: string | null | undefined): string {
  return ENVIRONMENT_LABELS[(env as ServiceEnvironment) || "TEST"] || ENVIRONMENT_LABELS.TEST;
}
