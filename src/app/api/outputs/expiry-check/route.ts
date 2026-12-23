import { NextRequest, NextResponse } from "next/server";
import { identityFromRequest } from "@/lib/demo-identity";
import { checkAllOutputExpiry } from "@/lib/service-outputs-server";

// فحص شامل لانتهاء المخرجات (مسؤول النظام): ينشئ تنبيهًا واحدًا للمستفيد
// لكل مخرج دخل مدة notifyBeforeDays ولم يُنبَّه عنه بعد. لا تجديد آلي.
export async function POST(request: NextRequest) {
  const user = identityFromRequest(request);
  if (user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "الفحص الشامل لانتهاء المخرجات من صلاحية مسؤول النظام." },
      { status: 403 }
    );
  }
  const result = await checkAllOutputExpiry();
  return NextResponse.json({
    checkedRequests: result.checkedRequests,
    notifiedCount: result.notified.length,
    notified: result.notified,
  });
}
